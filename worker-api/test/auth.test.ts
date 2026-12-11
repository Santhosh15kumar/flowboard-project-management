import { env } from 'cloudflare:workers';
import { SignJWT } from 'jose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.js';
import { resetFirebaseCertificateCacheForTests } from '../src/auth/firebase-id-token.js';
import type { Env } from '../src/env.js';
import { certificateResponse, firebaseKey, firebaseToken, rotatedFirebaseKey } from './firebase-token-fixture.js';

const database = env.DB;
const workerEnv = env as unknown as Env;
let certificateFetch: ReturnType<typeof vi.fn>;

async function request(path: string, method = 'GET', body?: unknown, token?: string): Promise<Response> {
  return worker.fetch(new Request(`https://flowboard.test${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), workerEnv, {} as ExecutionContext);
}

async function payload(response: Response): Promise<Record<string, unknown>> {
  return response.json() as Promise<Record<string, unknown>>;
}

beforeEach(async () => {
  resetFirebaseCertificateCacheForTests();
  certificateFetch = vi.fn(async () => certificateResponse([firebaseKey]));
  vi.stubGlobal('fetch', certificateFetch);
  await database.prepare(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    password_hash TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    firebase_uid TEXT UNIQUE
  )`).run();
  await database.prepare('DELETE FROM users').run();
});

describe('Firebase Worker authentication and profile provisioning', () => {
  it('serves health and preserves same-origin response behavior', async () => {
    const response = await request('/api/health');
    expect(response.status).toBe(200);
    expect((await payload(response)).success).toBe(true);
    expect(response.headers.has('access-control-allow-origin')).toBe(false);
    expect((await request('/api/health', 'POST')).status).toBe(405);
  });

  it('provisions a new passwordless numeric D1 profile and then serves it from /me', async () => {
    const token = await firebaseToken({ name: 'Ada Lovelace' });
    const provision = await request('/api/auth/provision', 'POST', {}, token);
    const provisionBody = await payload(provision);
    expect(provision.status).toBe(201);
    expect(provisionBody.success).toBe(true);
    const saved = await database.prepare(`SELECT id, name, email, password_hash, firebase_uid
      FROM users WHERE firebase_uid = ?`).bind('firebase-test-uid')
      .first<Record<string, unknown>>();
    expect(saved).toMatchObject({ id: expect.any(Number), name: 'Ada Lovelace', email: 'person@example.test', password_hash: null, firebase_uid: 'firebase-test-uid' });

    const profile = await request('/api/auth/me', 'GET', undefined, token);
    expect(profile.status).toBe(200);
    expect((await payload(profile)).data).toEqual({ user: { id: saved?.id, email: 'person@example.test' } });
  });

  it('does not create a D1 user from GET /me and requires provision first', async () => {
    const token = await firebaseToken();
    expect((await request('/api/auth/me', 'GET', undefined, token)).status).toBe(403);
    expect(await database.prepare('SELECT COUNT(*) AS count FROM users').first<{ count: number }>()).toMatchObject({ count: 0 });
  });

  it('links a matching existing account only when Firebase email is verified and preserves its numeric ID and hash', async () => {
    await database.prepare('INSERT INTO users (id, name, email, password_hash) VALUES (73, ?, ?, ?)')
      .bind('Legacy User', 'person@example.test', 'preserved-pbkdf-hash').run();
    const unverified = await firebaseToken({ email_verified: false });
    const rejectedLink = await request('/api/auth/provision', 'POST', {}, unverified);
    expect(rejectedLink.status).toBe(403);
    expect(await payload(rejectedLink)).toMatchObject({ code: 'EMAIL_VERIFICATION_REQUIRED' });
    const untouched = await database.prepare('SELECT id, password_hash, firebase_uid FROM users WHERE id = 73')
      .first<Record<string, unknown>>();
    expect(untouched).toEqual({ id: 73, password_hash: 'preserved-pbkdf-hash', firebase_uid: null });

    const verified = await firebaseToken();
    const linked = await request('/api/auth/provision', 'POST', {}, verified);
    expect(linked.status).toBe(200);
    const result = await database.prepare('SELECT id, password_hash, firebase_uid FROM users WHERE id = 73')
      .first<Record<string, unknown>>();
    expect(result).toEqual({ id: 73, password_hash: 'preserved-pbkdf-hash', firebase_uid: 'firebase-test-uid' });
  });

  it('rejects an unverified token for an already-linked user on provision and /me', async () => {
    await database.prepare('INSERT INTO users (id, name, email, firebase_uid) VALUES (73, ?, ?, ?)')
      .bind('Linked User', 'person@example.test', 'firebase-test-uid').run();
    const token = await firebaseToken({ email_verified: false });

    const provision = await request('/api/auth/provision', 'POST', {}, token);
    const profile = await request('/api/auth/me', 'GET', undefined, token);
    const expected = 'Verify your email address to continue using FlowBoard.';

    expect(provision.status).toBe(403);
    expect(await payload(provision)).toMatchObject({ success: false, code: 'EMAIL_VERIFICATION_REQUIRED', message: expected });
    expect(profile.status).toBe(403);
    expect(await payload(profile)).toMatchObject({ success: false, code: 'EMAIL_VERIFICATION_REQUIRED', message: expected });
    expect(await database.prepare('SELECT id, firebase_uid FROM users WHERE id = 73')
      .first<Record<string, unknown>>()).toEqual({ id: 73, firebase_uid: 'firebase-test-uid' });
  });

  it('rejects an unverified token before provisioning a new user', async () => {
    const token = await firebaseToken({ email_verified: false });
    const response = await request('/api/auth/provision', 'POST', {}, token);

    expect(response.status).toBe(403);
    expect(await payload(response)).toMatchObject({
      success: false,
      code: 'EMAIL_VERIFICATION_REQUIRED',
      message: 'Verify your email address to continue using FlowBoard.',
    });
    expect(await database.prepare('SELECT COUNT(*) AS count FROM users').first<{ count: number }>())
      .toMatchObject({ count: 0 });
  });

  it('rejects email and UID conflicts without merging or overwriting another user', async () => {
    await database.prepare('INSERT INTO users (name, email, firebase_uid) VALUES (?, ?, ?)')
      .bind('Other', 'person@example.test', 'different-uid').run();
    expect((await request('/api/auth/provision', 'POST', {}, await firebaseToken())).status).toBe(409);
    expect(await database.prepare('SELECT COUNT(*) AS count FROM users').first<{ count: number }>()).toMatchObject({ count: 1 });

    const alreadyLinkedToken = await firebaseToken({ email: 'changed@example.test' });
    await database.prepare('INSERT INTO users (name, email, firebase_uid) VALUES (?, ?, ?)')
      .bind('UID owner', 'uid-owner@example.test', 'firebase-test-uid').run();
    await database.prepare('INSERT INTO users (name, email, firebase_uid) VALUES (?, ?, ?)')
      .bind('Email owner', 'changed@example.test', 'email-owner-uid').run();
    expect((await request('/api/auth/provision', 'POST', {}, alreadyLinkedToken)).status).toBe(409);
  });

  it('handles concurrent provisioning of the same Firebase UID safely', async () => {
    const token = await firebaseToken();
    const [first, second] = await Promise.all([
      request('/api/auth/provision', 'POST', {}, token),
      request('/api/auth/provision', 'POST', {}, token),
    ]);
    expect([first.status, second.status].every((status) => status === 200 || status === 201)).toBe(true);
    expect(await database.prepare('SELECT COUNT(*) AS count FROM users WHERE firebase_uid = ?')
      .bind('firebase-test-uid').first<{ count: number }>()).toMatchObject({ count: 1 });
  });

  it('rejects invalid signatures, old HS256 tokens, invalid claims and malformed credentials', async () => {
    const validButTampered = await firebaseToken();
    const parts = validButTampered.split('.');
    const firstSignatureCharacter = parts[2]?.[0] === 'A' ? 'B' : 'A';
    parts[2] = `${firstSignatureCharacter}${parts[2]?.slice(1) ?? ''}`;
    const wrongKeyToken = parts.join('.');
    expect((await request('/api/auth/provision', 'POST', {}, wrongKeyToken)).status).toBe(401);
    const legacyHsToken = await new SignJWT({ email: 'person@example.test' })
      .setProtectedHeader({ alg: 'HS256' }).setSubject('1').setExpirationTime('1h')
      .sign(new TextEncoder().encode('old-worker-shared-secret-for-test-only'));
    expect((await request('/api/auth/me', 'GET', undefined, legacyHsToken)).status).toBe(401);
    expect((await request('/api/auth/me')).status).toBe(401);
    expect((await request('/api/auth/me', 'GET', undefined, 'not-a-jwt')).status).toBe(401);

    const invalidCases = [
      { aud: 'another-project' },
      { iss: 'https://securetoken.google.com/another-project' },
      { exp: Math.floor(Date.now() / 1000) - 30 },
      { iat: Math.floor(Date.now() / 1000) + 60 },
      { auth_time: Math.floor(Date.now() / 1000) + 60 },
      { sub: '' },
    ];
    for (const claims of invalidCases) {
      expect((await request('/api/auth/provision', 'POST', {}, await firebaseToken(claims))).status).toBe(401);
    }
  });

  it('refreshes certificates for an unknown kid and supports key rotation', async () => {
    let fetchCount = 0;
    certificateFetch.mockImplementation(async () => {
      fetchCount += 1;
      return certificateResponse(fetchCount === 1 ? [firebaseKey] : [firebaseKey, rotatedFirebaseKey]);
    });
    const rotated = await firebaseToken({}, rotatedFirebaseKey);
    expect((await request('/api/auth/provision', 'POST', {}, rotated)).status).toBe(201);
    expect(fetchCount).toBe(2);
  });

  it('shares concurrent certificate refreshes and returns 503 when Firebase certificates are unavailable', async () => {
    certificateFetch.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return certificateResponse([firebaseKey]);
    });
    const missingKeyToken = await firebaseToken({}, rotatedFirebaseKey);
    const responses = await Promise.all([
      request('/api/auth/me', 'GET', undefined, missingKeyToken),
      request('/api/auth/me', 'GET', undefined, missingKeyToken),
    ]);
    expect(responses.map(({ status }) => status)).toEqual([401, 401]);
    expect(certificateFetch).toHaveBeenCalledTimes(2);

    resetFirebaseCertificateCacheForTests();
    certificateFetch.mockRejectedValue(new Error('offline'));
    expect((await request('/api/auth/me', 'GET', undefined, await firebaseToken())).status).toBe(503);
  });

  it('uses only POST for provisioning and retires the old password endpoints', async () => {
    expect((await request('/api/auth/provision')).status).toBe(405);
    expect((await request('/api/auth/register', 'POST', { email: 'a@b.test', password: 'password123', name: 'A' })).status).toBe(410);
    expect((await request('/api/auth/login', 'POST', { email: 'a@b.test', password: 'password123' })).status).toBe(410);
  });
});
