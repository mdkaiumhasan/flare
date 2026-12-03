import { createSign } from 'node:crypto';

interface ServiceAccount {
  project_id: string;
  private_key: string;
  client_email: string;
}

let cachedServiceAccount: ServiceAccount | null | undefined;
let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function getServiceAccount(): ServiceAccount | null {
  if (cachedServiceAccount !== undefined) return cachedServiceAccount;
  const raw = process.env['FIREBASE_SERVICE_ACCOUNT_JSON'];
  if (!raw || !raw.trim()) {
    cachedServiceAccount = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (parsed.project_id && parsed.private_key && parsed.client_email) {
      cachedServiceAccount = {
        project_id: parsed.project_id,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
        client_email: parsed.client_email,
      };
      return cachedServiceAccount;
    }
  } catch {
    // Invalid JSON in FIREBASE_SERVICE_ACCOUNT_JSON
  }
  cachedServiceAccount = null;
  return null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken(sa: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > now + 120) {
    return cachedAccessToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const jwt = `${signingInput}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;

  cachedAccessToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in ?? 3600),
  };
  return cachedAccessToken.token;
}

export interface FcmPushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export async function sendFcmPushToToken(
  token: string,
  payload: FcmPushPayload
): Promise<{ ok: boolean; invalidToken?: boolean }> {
  const sa = getServiceAccount();
  if (!sa || !token) return { ok: false };

  const accessToken = await getAccessToken(sa);
  if (!accessToken) return { ok: false };

  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          notification: {
            title: payload.title,
            body: payload.body,
          },
          data: payload.data ?? {},
          android: {
            priority: 'HIGH',
            notification: {
              channel_id: 'default',
              color: '#EC297B',
            },
          },
        },
      }),
    }
  );

  if (res.ok) return { ok: true };

  try {
    const errText = await res.text();
    if (
      res.status === 404 ||
      errText.includes('UNREGISTERED') ||
      errText.includes('INVALID_ARGUMENT')
    ) {
      return { ok: false, invalidToken: true };
    }
  } catch {
    // ignore parse errors
  }
  return { ok: false };
}

export function isFcmConfigured(): boolean {
  return getServiceAccount() !== null;
}
