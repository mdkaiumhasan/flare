package ingestion

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const MaxEphemeralUploadBytes = 8 * 1024 * 1024 // 8 MB strict bound for 6s voice/glimpse clips

var allowedMediaMimeExt = map[string]string{
	"audio/opus": "opus",
	"audio/ogg":  "ogg",
	"video/mp4":  "mp4",
	"image/webp": "webp",
}

type PresignedUploadGrant struct {
	ObjectKey          string            `json:"objectKey"`
	UploadPutURL       string            `json:"uploadPutUrl"`
	Bucket             string            `json:"bucket"`
	ContentType        string            `json:"contentType"`
	MaxBytes           int               `json:"maxBytes"`
	UrlExpiresInSec    int               `json:"urlExpiresInSec"`
	AutoDeletesAfterHr int               `json:"autoDeletesAfterHours"`
	RequiredHeaders    map[string]string `json:"requiredHeaders"`
}

// R2Presigner issues standards-compliant AWS Signature Version 4 (AWS4-HMAC-SHA256)
// presigned PUT URLs for Cloudflare R2 / MinIO 2-hour auto-deleting ephemeral media buckets.
type R2Presigner struct {
	endpointURL string
	basePath    string
	hostHeader  string
	accessKey   string
	secretKey   string
	bucket      string
	region      string
}

func NewR2Presigner(endpointURL, accessKey, secretKey, bucket, region string) (*R2Presigner, error) {
	parsed, err := url.Parse(endpointURL)
	if err != nil || parsed.Host == "" {
		return nil, errors.New("invalid S3/R2 endpoint URL")
	}
	if region == "" {
		region = "auto"
	}
	return &R2Presigner{
		endpointURL: strings.TrimRight(parsed.Scheme+"://"+parsed.Host+strings.TrimRight(parsed.Path, "/"), "/"),
		basePath:    strings.TrimRight(parsed.Path, "/"),
		hostHeader:  parsed.Host,
		accessKey:   accessKey,
		secretKey:   secretKey,
		bucket:      bucket,
		region:      region,
	}, nil
}

func (p *R2Presigner) IssueEphemeralPutURL(
	userID, flareID, contentType string,
	contentLengthBytes int,
	now time.Time,
) (PresignedUploadGrant, error) {
	cleanMime := strings.ToLower(strings.TrimSpace(contentType))
	ext, ok := allowedMediaMimeExt[cleanMime]
	if !ok {
		return PresignedUploadGrant{}, errors.New("UNSUPPORTED_EPHEMERAL_MEDIA_CONTENT_TYPE")
	}
	if contentLengthBytes <= 0 || contentLengthBytes > MaxEphemeralUploadBytes {
		return PresignedUploadGrant{}, errors.New("EPHEMERAL_MEDIA_SIZE_OUT_OF_BOUNDS")
	}
	cleanFlareID := sanitizePathToken(flareID)
	if len(cleanFlareID) < 4 {
		return PresignedUploadGrant{}, errors.New("INVALID_FLARE_ID")
	}

	userHash := sha256.Sum256([]byte("r2-anon:" + userID))
	utc := now.UTC()
	hourPartition := utc.Format("2006-01-02-15")
	objectKey := fmt.Sprintf("ephemeral/2h/%s/%s/%s.%s", hourPartition, hex.EncodeToString(userHash[:8]), cleanFlareID, ext)

	amzDate := utc.Format("20060102T150405Z")
	dateStamp := utc.Format("20060102")
	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, p.region)
	credential := fmt.Sprintf("%s/%s", p.accessKey, credentialScope)

	// Sorted canonical query parameters per AWS SigV4 specification
	// Cryptographically signs content-length to prevent oversized upload abuse!
	query := url.Values{}
	query.Set("X-Amz-Algorithm", "AWS4-HMAC-SHA256")
	query.Set("X-Amz-Credential", credential)
	query.Set("X-Amz-Date", amzDate)
	query.Set("X-Amz-Expires", "120")
	query.Set("X-Amz-SignedHeaders", "content-length;content-type;host")
	canonicalQueryString := strings.ReplaceAll(query.Encode(), "+", "%20")

	// SigV4 canonical URI must include any reverse-proxy base path of the endpoint
	canonicalURI := p.basePath + "/" + p.bucket + "/" + objectKey
	canonicalHeaders := fmt.Sprintf(
		"content-length:%d\ncontent-type:%s\nhost:%s\n",
		contentLengthBytes,
		cleanMime,
		p.hostHeader,
	)
	signedHeaders := "content-length;content-type;host"

	canonicalRequest := strings.Join([]string{
		"PUT",
		canonicalURI,
		canonicalQueryString,
		canonicalHeaders,
		signedHeaders,
		"UNSIGNED-PAYLOAD",
	}, "\n")

	crHash := sha256.Sum256([]byte(canonicalRequest))
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		hex.EncodeToString(crHash[:]),
	}, "\n")

	signingKey := deriveSigV4Key(p.secretKey, dateStamp, p.region, "s3")
	sig := hex.EncodeToString(hmacSHA256(signingKey, []byte(stringToSign)))

	finalURL := fmt.Sprintf("%s://%s%s?%s&X-Amz-Signature=%s", p.scheme(), p.hostHeader, canonicalURI, canonicalQueryString, sig)

	return PresignedUploadGrant{
		ObjectKey:          objectKey,
		UploadPutURL:       finalURL,
		Bucket:             p.bucket,
		ContentType:        cleanMime,
		MaxBytes:           MaxEphemeralUploadBytes,
		UrlExpiresInSec:    120,
		AutoDeletesAfterHr: 2,
		RequiredHeaders: map[string]string{
			"Content-Length": strconv.Itoa(contentLengthBytes),
			"Content-Type":   cleanMime,
		},
	}, nil
}

func (p *R2Presigner) scheme() string {
	if i := strings.Index(p.endpointURL, "://"); i > 0 {
		return p.endpointURL[:i]
	}
	return "https"
}

func hmacSHA256(key, data []byte) []byte {
	m := hmac.New(sha256.New, key)
	_, _ = m.Write(data)
	return m.Sum(nil)
}

func deriveSigV4Key(secret, dateStamp, region, service string) []byte {
	kDate := hmacSHA256([]byte("AWS4"+secret), []byte(dateStamp))
	kRegion := hmacSHA256(kDate, []byte(region))
	kService := hmacSHA256(kRegion, []byte(service))
	return hmacSHA256(kService, []byte("aws4_request"))
}

func sanitizePathToken(s string) string {
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		}
	}
	return b.String()
}
