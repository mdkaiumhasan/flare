/**
 * FLARE Mobile Firebase Auth REST Client
 * - Mandatory Email Verification on Signup & Email Login
 * - Temp / Disposable Email Blocker
 * - Zero native SDK dependency (pure fetch to Google Identity Toolkit)
 */

const FIREBASE_API_KEY = 'AIzaSyB6_5i6xneGZ-tTOHIdYV1WThrkvm_TAI4';
const IDENTITY_BASE = 'https://identitytoolkit.googleapis.com/v1';

const DISPOSABLE_DOMAINS = new Set([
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

export function isDisposableEmailClient(email: string): boolean {
  const clean = email.trim().toLowerCase();
  const parts = clean.split('@');
  if (parts.length !== 2) return true;
  const domain = parts[1] ?? '';
  if (!domain || !domain.includes('.')) return true;
  return DISPOSABLE_DOMAINS.has(domain);
}

function mapFirebaseError(code: string): string {
  switch (code) {
    case 'EMAIL_EXISTS':
      return 'An account with this email already exists. Please sign in.';
    case 'INVALID_EMAIL':
      return 'Please enter a valid email address.';
    case 'WEAK_PASSWORD':
      return 'Password must be at least 6 characters.';
    case 'EMAIL_NOT_FOUND':
    case 'INVALID_PASSWORD':
    case 'INVALID_LOGIN_CREDENTIALS':
      return 'Incorrect email or password.';
    case 'TOO_MANY_ATTEMPTS_TRY_LATER':
      return 'Too many attempts. Please try again in a few minutes.';
    default:
      return code ? code.replace(/_/g, ' ') : 'Authentication failed. Please try again.';
  }
}

export async function firebaseSignUpAndSendVerification(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<{ idToken: string; email: string }> {
  const email = input.email.trim().toLowerCase();
  if (!email.includes('@') || isDisposableEmailClient(email)) {
    throw new Error('Please use a real email address. Temporary or disposable emails are not allowed.');
  }

  const signUpRes = await fetch(`${IDENTITY_BASE}/accounts:signUp?key=${FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: input.password,
      returnSecureToken: true,
    }),
  });
  const signUpData = (await signUpRes.json()) as {
    idToken?: string;
    error?: { message?: string };
  };
  if (!signUpRes.ok || !signUpData.idToken) {
    throw new Error(mapFirebaseError(signUpData.error?.message ?? ''));
  }

  // Update display name
  if (input.displayName.trim()) {
    await fetch(`${IDENTITY_BASE}/accounts:update?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken: signUpData.idToken,
        displayName: input.displayName.trim().slice(0, 40),
      }),
    }).catch(() => {});
  }

  // Send mandatory verification email
  const verifyRes = await fetch(`${IDENTITY_BASE}/accounts:sendOobCode?key=${FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestType: 'VERIFY_EMAIL',
      idToken: signUpData.idToken,
    }),
  });
  if (!verifyRes.ok) {
    throw new Error('Account created, but failed to send verification email. Try signing in to resend.');
  }

  return { idToken: signUpData.idToken, email };
}

export async function firebaseCheckEmailVerified(idToken: string): Promise<boolean> {
  const res = await fetch(`${IDENTITY_BASE}/accounts:lookup?key=${FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as {
    users?: Array<{ emailVerified?: boolean }>;
  };
  return Boolean(data.users?.[0]?.emailVerified);
}

export async function firebaseResendVerification(idToken: string): Promise<void> {
  const res = await fetch(`${IDENTITY_BASE}/accounts:sendOobCode?key=${FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestType: 'VERIFY_EMAIL',
      idToken,
    }),
  });
  if (!res.ok) {
    throw new Error('Could not resend verification email right now. Please wait a minute and try again.');
  }
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@') || isDisposableEmailClient(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  const res = await fetch(`${IDENTITY_BASE}/accounts:sendOobCode?key=${FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestType: 'PASSWORD_RESET',
      email: cleanEmail,
    }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    const code = data.error?.message ?? '';
    if (code === 'EMAIL_NOT_FOUND') {
      throw new Error('No account found with this email address.');
    }
    throw new Error('Could not send password reset email right now. Please try again.');
  }
}

export async function firebaseSignInVerified(
  email: string,
  password: string
): Promise<{ ok: true; idToken: string } | { ok: false; needsVerification: true; idToken: string; email: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (isDisposableEmailClient(cleanEmail)) {
    throw new Error('Temporary or disposable email addresses are not allowed.');
  }

  const signInRes = await fetch(
    `${IDENTITY_BASE}/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        password,
        returnSecureToken: true,
      }),
    }
  );
  const signInData = (await signInRes.json()) as {
    idToken?: string;
    error?: { message?: string };
  };
  if (!signInRes.ok || !signInData.idToken) {
    throw new Error(mapFirebaseError(signInData.error?.message ?? ''));
  }

  const lookupRes = await fetch(`${IDENTITY_BASE}/accounts:lookup?key=${FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: signInData.idToken }),
  });
  const lookupData = (await lookupRes.json()) as {
    users?: Array<{ emailVerified?: boolean; email?: string }>;
  };
  const verified = Boolean(lookupData.users?.[0]?.emailVerified);
  if (!verified) {
    return {
      ok: false,
      needsVerification: true,
      idToken: signInData.idToken,
      email: cleanEmail,
    };
  }

  return { ok: true, idToken: signInData.idToken };
}
