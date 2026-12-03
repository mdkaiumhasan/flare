const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  'dispostable.com',
  'fakeinbox.com',
  'getnada.com',
  'guerrillamail.com',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'maildrop.cc',
  'mailinator.com',
  'mintemail.com',
  'mohmal.com',
  'sharklasers.com',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'tempmail.net',
  'throwawaymail.com',
  'trashmail.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

export function isDisposableEmail(email: string): boolean {
  const parts = email.trim().toLowerCase().split('@');
  if (parts.length !== 2) return true;
  const domain = parts[1] ?? '';
  if (!domain || !domain.includes('.')) return true;
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl: string | null;
  providerId: string;
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ ok: true; user: VerifiedFirebaseUser } | { ok: false; error: string }> {
  const apiKey = process.env['FIREBASE_WEB_API_KEY']?.trim();
  if (!apiKey) {
    return { ok: false, error: 'Firebase Auth is not configured on the server.' };
  }
  const cleanToken = idToken.trim();
  if (!cleanToken) {
    return { ok: false, error: 'Missing Firebase ID token.' };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: cleanToken }),
      }
    );
    if (!res.ok) {
      return { ok: false, error: 'Invalid or expired Firebase session.' };
    }
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        photoUrl?: string;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const u = data.users?.[0];
    if (!u?.localId || !u.email) {
      return { ok: false, error: 'Firebase account is missing email or UID.' };
    }
    const providerId = u.providerUserInfo?.[0]?.providerId ?? 'password';
    return {
      ok: true,
      user: {
        uid: u.localId,
        email: u.email.trim().toLowerCase(),
        emailVerified: Boolean(u.emailVerified),
        displayName: (u.displayName ?? u.email.split('@')[0] ?? 'Flare User').trim(),
        photoUrl: u.photoUrl ?? null,
        providerId,
      },
    };
  } catch {
    return { ok: false, error: 'Failed to verify Firebase token.' };
  }
}
