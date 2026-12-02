import { createHash } from 'node:crypto';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

const DEFAULT_CLOUDINARY_CONFIG: CloudinaryConfig = {
  cloudName: process.env['CLOUDINARY_CLOUD_NAME'] ?? 'zyi5vjav',
  apiKey: process.env['CLOUDINARY_API_KEY'] ?? '186589645835332',
  apiSecret: process.env['CLOUDINARY_API_SECRET'] ?? '-YexoOx9Dxp3-gzCY0eh-RR8OsY',
};

export type FlareMediaKind = 'avatar' | 'cover' | 'post_image' | 'voice_audio' | 'video';

/**
 * Smart Compression transformation presets:
 * - Preserves crisp visual/audio quality while cutting storage by 60-80%.
 */
function getSmartTransformation(
  kind: FlareMediaKind,
  opts?: { flipHorizontal?: boolean }
): {
  resourceType: 'image' | 'video';
  transformation: string;
  folder: string;
} {
  const flipPrefix = opts?.flipHorizontal ? 'a_hflip,' : '';
  switch (kind) {
    case 'avatar':
      return {
        resourceType: 'image',
        transformation: `${flipPrefix}c_limit,w_800,h_800,q_auto:best,f_auto`,
        folder: 'flare/avatars',
      };
    case 'cover':
      return {
        resourceType: 'image',
        transformation: `${flipPrefix}c_limit,w_1920,h_1080,q_auto:best,f_auto`,
        folder: 'flare/covers',
      };
    case 'post_image':
      return {
        resourceType: 'image',
        transformation: `${flipPrefix}c_limit,w_1600,h_1600,q_auto:best,f_auto`,
        folder: 'flare/moments',
      };
    case 'voice_audio':
      return {
        resourceType: 'video',
        transformation: 'q_auto:best,ac_aac,br_96k',
        folder: 'flare/voice',
      };
    case 'video':
      return {
        resourceType: 'video',
        transformation: 'c_limit,w_1280,h_1280,q_auto:best,vc_auto',
        folder: 'flare/videos',
      };
  }
}

/**
 * Generates short-lived signed Cloudinary upload parameters so mobile/web clients
 * can upload 60s videos or multi-image batches directly to Cloudinary with zero
 * server RAM buffering.
 */
export function generateSignedCloudinaryUpload(
  kind: FlareMediaKind,
  opts?: { flipHorizontal?: boolean },
  config: CloudinaryConfig = DEFAULT_CLOUDINARY_CONFIG
): {
  readonly uploadUrl: string;
  readonly apiKey: string;
  readonly cloudName: string;
  readonly timestamp: string;
  readonly folder: string;
  readonly transformation: string;
  readonly signature: string;
} {
  const { resourceType, transformation, folder } = getSmartTransformation(kind, opts);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const paramsToSign = `folder=${folder}&timestamp=${timestamp}&transformation=${transformation}${config.apiSecret}`;
  const signature = createHash('sha1').update(paramsToSign).digest('hex');
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/upload`,
    apiKey: config.apiKey,
    cloudName: config.cloudName,
    timestamp,
    folder,
    transformation,
    signature,
  };
}

/**
 * Uploads a base64 data URI to Cloudinary with Smart Compression.
 * Returns the optimized HTTPS URL, or falls back to the input if not a data URI or on error.
 */
export async function uploadMediaSmartCompressed(
  dataUriOrUrl: string | null | undefined,
  kind: FlareMediaKind,
  opts?: { flipHorizontal?: boolean },
  config: CloudinaryConfig = DEFAULT_CLOUDINARY_CONFIG
): Promise<string | null> {
  if (!dataUriOrUrl) return null;
  if (!dataUriOrUrl.startsWith('data:')) {
    return dataUriOrUrl;
  }
  if (!config.cloudName || !config.apiKey || !config.apiSecret) {
    return dataUriOrUrl;
  }

  try {
    const { resourceType, transformation, folder } = getSmartTransformation(kind, opts);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const paramsToSign = `folder=${folder}&timestamp=${timestamp}&transformation=${transformation}${config.apiSecret}`;
    const signature = createHash('sha1').update(paramsToSign).digest('hex');

    const form = new URLSearchParams();
    form.set('file', dataUriOrUrl);
    form.set('api_key', config.apiKey);
    form.set('timestamp', timestamp);
    form.set('folder', folder);
    form.set('transformation', transformation);
    form.set('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/upload`;
    const res = await fetch(endpoint, {
      method: 'POST',
      body: form,
    });

    if (!res.ok) {
      return dataUriOrUrl;
    }
    const json = (await res.json()) as { secure_url?: string };
    return json.secure_url ?? dataUriOrUrl;
  } catch {
    return dataUriOrUrl;
  }
}
