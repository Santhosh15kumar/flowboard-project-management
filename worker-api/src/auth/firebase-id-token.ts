import { decodeProtectedHeader, importX509, jwtVerify, type JWTPayload } from 'jose';

const FIREBASE_CERTIFICATE_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_TOKEN_LENGTH = 16_384;
const MAX_CERTIFICATE_BYTES = 16_384;
const MAX_CACHE_AGE_SECONDS = 86_400;
const DEFAULT_CACHE_AGE_SECONDS = 300;

export class FirebaseTokenError extends Error {
  constructor(message = 'Invalid Firebase ID token') {
    super(message);
    this.name = 'FirebaseTokenError';
  }
}

export class FirebaseVerificationUnavailableError extends Error {
  constructor(message = 'Firebase token verification is temporarily unavailable') {
    super(message);
    this.name = 'FirebaseVerificationUnavailableError';
  }
}

export interface FirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

interface CertificateCache {
  certificates: Map<string, string>;
  expiresAt: number;
}

let certificateCache: CertificateCache | null = null;
let certificateRefresh: Promise<CertificateCache> | null = null;

/** Clears isolate-local certificate state for deterministic test isolation. */
export function resetFirebaseCertificateCacheForTests(): void {
  certificateCache = null;
  certificateRefresh = null;
}

function cacheAge(response: Response): number {
  const value = response.headers.get('cache-control') ?? '';
  const match = /(?:^|,)\s*max-age=(\d+)/iu.exec(value);
  if (!match) return DEFAULT_CACHE_AGE_SECONDS;
  return Math.min(Number(match[1]), MAX_CACHE_AGE_SECONDS);
}

async function fetchCertificates(forceRefresh = false): Promise<CertificateCache> {
  if (!forceRefresh && certificateCache && certificateCache.expiresAt > Date.now()) {
    return certificateCache;
  }
  if (certificateRefresh) return certificateRefresh;

  certificateRefresh = (async () => {
    let response: Response;
    try {
      response = await fetch(FIREBASE_CERTIFICATE_URL, {
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw new FirebaseVerificationUnavailableError();
    }
    if (!response.ok) throw new FirebaseVerificationUnavailableError();

    let raw: unknown;
    try {
      raw = await response.json();
    } catch {
      throw new FirebaseVerificationUnavailableError();
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new FirebaseVerificationUnavailableError();
    }

    const certificates = new Map<string, string>();
    for (const [kid, certificate] of Object.entries(raw)) {
      if (kid && typeof certificate === 'string' && certificate.length <= MAX_CERTIFICATE_BYTES &&
          certificate.includes('-----BEGIN CERTIFICATE-----')) {
        certificates.set(kid, certificate);
      }
    }
    if (!certificates.size) throw new FirebaseVerificationUnavailableError();

    const next: CertificateCache = {
      certificates,
      expiresAt: Date.now() + cacheAge(response) * 1000,
    };
    certificateCache = next;
    return next;
  })().finally(() => {
    certificateRefresh = null;
  });

  return certificateRefresh;
}

async function signingKey(kid: string): Promise<CryptoKey> {
  let cached = await fetchCertificates();
  let certificate = cached.certificates.get(kid);
  if (!certificate) {
    cached = await fetchCertificates(true);
    certificate = cached.certificates.get(kid);
  }
  if (!certificate) throw new FirebaseTokenError('Unknown Firebase signing key');
  try {
    return await importX509(certificate, 'RS256');
  } catch {
    throw new FirebaseVerificationUnavailableError('Firebase signing certificate is invalid');
  }
}

function validateClaims(payload: JWTPayload, projectId: string): FirebaseIdentity {
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128 ||
      typeof payload.email !== 'string' || !payload.email.trim() ||
      typeof payload.email_verified !== 'boolean' ||
      typeof payload.auth_time !== 'number' || !Number.isSafeInteger(payload.auth_time) || payload.auth_time <= 0 || payload.auth_time > now ||
      typeof payload.iat !== 'number' || !Number.isSafeInteger(payload.iat) || payload.iat <= 0 || payload.iat > now ||
      typeof payload.exp !== 'number' || !Number.isSafeInteger(payload.exp) || payload.exp <= now) {
    throw new FirebaseTokenError('Firebase ID token claims are invalid');
  }

  return {
    uid: payload.sub,
    email: payload.email.trim(),
    emailVerified: payload.email_verified,
    name: typeof payload.name === 'string' ? payload.name : null,
  };
}

export async function verifyFirebaseIdToken(token: string, projectId: string): Promise<FirebaseIdentity> {
  if (!projectId || projectId.startsWith('__SET_') || token.length > MAX_TOKEN_LENGTH) {
    throw new FirebaseTokenError();
  }

  let header: ReturnType<typeof decodeProtectedHeader>;
  try {
    header = decodeProtectedHeader(token);
  } catch {
    throw new FirebaseTokenError();
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid || header.kid.length > 256) {
    throw new FirebaseTokenError();
  }

  const key = await signingKey(header.kid);
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, key, {
      algorithms: ['RS256'],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      requiredClaims: ['sub', 'iat', 'exp', 'auth_time', 'aud', 'iss'],
      maxTokenAge: '1h',
      clockTolerance: 5,
    }));
  } catch {
    throw new FirebaseTokenError();
  }
  return validateClaims(payload, projectId);
}
