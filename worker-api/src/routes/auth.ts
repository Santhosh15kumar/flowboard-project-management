import type { Env } from '../env.js';
import { FirebaseTokenError, FirebaseVerificationUnavailableError, verifyFirebaseIdToken } from '../auth/firebase-id-token.js';
import type { AuthClaims } from '../auth/jwt.js';
import {
  findUserByFirebaseUid,
  findUserByEmail,
  provisionFirebaseUser,
  type UserRecord,
  usersDatabase,
  UserProvisionConflictError,
  VerifiedEmailRequiredError,
} from '../db/users.repository.js';

type ApiResponse = { success: boolean; message?: string; data?: unknown; code?: string };
type JsonObject = Record<string, unknown>;

export async function readJson(request: Request): Promise<JsonObject | null> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentType !== 'application/json' || (contentLength > 0 && contentLength > 16_384)) return null;
  if (!request.body) return null;
  try {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalLength = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalLength += value.byteLength;
      if (totalLength > 16_384) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as JsonObject : null;
  } catch {
    return null;
  }
}

function json(body: ApiResponse, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  const match = /^Bearer ([^\s]+)$/iu.exec(header ?? '');
  return match?.[1] ?? null;
}

export async function verifyRequestIdentity(request: Request, env: Env) {
  const token = bearerToken(request);
  if (!token) throw new FirebaseTokenError('Authentication token is required');
  if (!env.FIREBASE_PROJECT_ID || env.FIREBASE_PROJECT_ID.startsWith('__SET_')) {
    throw new FirebaseVerificationUnavailableError('Firebase project configuration is missing');
  }
  const identity = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);
  if (!identity.emailVerified) throw new VerifiedEmailRequiredError();
  return identity;
}

export async function resolveApplicationUser(request: Request, env: Env): Promise<AuthClaims> {
  const identity = await verifyRequestIdentity(request, env);
  const user = await findUserByFirebaseUid(usersDatabase(env), identity.uid);
  if (!user) throw new UserProvisionConflictError();
  return { id: user.id, email: user.email };
}

export async function currentUser(request: Request, env: Env): Promise<Response> {
  try {
    const user = await resolveApplicationUser(request, env);
    return json({ success: true, message: 'Authenticated user retrieved successfully', data: { user } });
  } catch (error) {
    return authenticationError(error);
  }
}

function normalizedEmail(email: string): string | null {
  const normalized = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalized) ? normalized : null;
}

export async function provision(request: Request, env: Env): Promise<Response> {
  let identity;
  try {
    identity = await verifyRequestIdentity(request, env);
  } catch (error) {
    return authenticationError(error);
  }

  const email = normalizedEmail(identity.email);
  if (!email) return json({ success: false, message: 'Firebase account must have a valid email address' }, 400);

  let prior: UserRecord | null;
  let emailMatch: UserRecord | null;
  try {
    prior = await findUserByFirebaseUid(usersDatabase(env), identity.uid);
    emailMatch = await findUserByEmail(usersDatabase(env), email);
  } catch {
    return json({ success: false, message: 'Unable to load the FlowBoard profile' }, 500);
  }
  const name = (identity.name ?? '').trim().slice(0, 100) || prior?.name || email.split('@', 1)[0].slice(0, 100) || 'FlowBoard user';
  try {
    const user = await provisionFirebaseUser(usersDatabase(env), {
      uid: identity.uid,
      email,
      emailVerified: identity.emailVerified,
      name,
    });
    return json({
      success: true,
      message: 'FlowBoard profile is ready',
      data: { user: { id: user.id, email: user.email, name: user.name } },
    }, prior || emailMatch ? 200 : 201);
  } catch (error) {
    if (error instanceof VerifiedEmailRequiredError) {
      return authenticationError(error);
    }
    if (error instanceof UserProvisionConflictError) {
      return json({ success: false, message: 'This Firebase account cannot be linked to the requested FlowBoard profile' }, 409);
    }
    return json({ success: false, message: 'Unable to provision the FlowBoard profile' }, 500);
  }
}

export function authenticationError(error: unknown): Response {
  if (error instanceof FirebaseVerificationUnavailableError) {
    return json({ success: false, message: 'Authentication verification is temporarily unavailable' }, 503);
  }
  if (error instanceof FirebaseTokenError) {
    return json({ success: false, message: error.message }, 401);
  }
  if (error instanceof VerifiedEmailRequiredError) {
    return json({
      success: false,
      code: 'EMAIL_VERIFICATION_REQUIRED',
      message: error.message,
    }, 403);
  }
  if (error instanceof UserProvisionConflictError) {
    return json({ success: false, message: 'FlowBoard profile has not been provisioned' }, 403);
  }
  return json({ success: false, message: 'Unable to verify authentication' }, 500);
}

export async function handleAuth(request: Request, env: Env): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  if (pathname === '/api/auth/me') {
    if (request.method !== 'GET') return json({ success: false, message: 'Method not allowed' }, 405);
    return currentUser(request, env);
  }
  if (pathname === '/api/auth/provision') {
    if (request.method !== 'POST') return json({ success: false, message: 'Method not allowed' }, 405);
    return provision(request, env);
  }
  if (pathname === '/api/auth/register' || pathname === '/api/auth/login') {
    return json({ success: false, message: 'Use Firebase Authentication for account access' }, 410);
  }
  return json({ success: false, message: 'Not found' }, 404);
}
