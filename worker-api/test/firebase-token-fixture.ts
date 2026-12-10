import { generateKeyPairSync, sign as signBytes } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';

function derLength(length: number): Buffer {
  if (length < 128) return Buffer.from([length]);
  const bytes: number[] = [];
  for (let remaining = length; remaining > 0; remaining >>>= 8) bytes.unshift(remaining & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function der(tag: number, value: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLength(value.length), value]);
}

function sequence(...values: Buffer[]): Buffer {
  return der(0x30, Buffer.concat(values));
}

function certificateFor(publicKey: ReturnType<typeof generateKeyPairSync>['publicKey'], privateKey: ReturnType<typeof generateKeyPairSync>['privateKey']): string {
  const algorithm = sequence(Buffer.from('06092a864886f70d01010b', 'hex'), der(0x05, Buffer.alloc(0)));
  const name = sequence(der(0x31, sequence(Buffer.from('0603550403', 'hex'), der(0x0c, Buffer.from('test-firebase-key')))));
  const now = new Date();
  const utc = (date: Date) => der(0x17, Buffer.from(date.toISOString().slice(2, 19).replace(/[-:T]/gu, '') + 'Z'));
  const validity = sequence(utc(new Date(now.getTime() - 86_400_000)), utc(new Date(now.getTime() + 86_400_000)));
  const spki = publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
  const tbs = sequence(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.from([1])),
    algorithm,
    name,
    validity,
    name,
    spki,
  );
  const signature = signBytes('RSA-SHA256', tbs, privateKey);
  const certificate = sequence(tbs, algorithm, der(0x03, Buffer.concat([Buffer.from([0]), signature])));
  const encoded = certificate.toString('base64').match(/.{1,64}/gu)?.join('\n') ?? '';
  return `-----BEGIN CERTIFICATE-----\n${encoded}\n-----END CERTIFICATE-----`;
}

function makeKey(kid: string) {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privatePem = pair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
  return { kid, privateKey: pair.privateKey, privatePem, certificate: certificateFor(pair.publicKey, pair.privateKey) };
}

export const firebaseKey = makeKey('test-key-1');
export const rotatedFirebaseKey = makeKey('test-key-2');

export async function firebaseToken(
  overrides: Record<string, unknown> = {},
  key = firebaseKey,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const privateKey = await importPKCS8(key.privatePem, 'RS256');
  const claims = {
    email: 'person@example.test',
    email_verified: true,
    auth_time: now,
    ...overrides,
  };
  let jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: key.kid, typ: 'JWT' })
  if (!('iss' in overrides)) jwt = jwt.setIssuer('https://securetoken.google.com/flowboard-test');
  if (!('aud' in overrides)) jwt = jwt.setAudience('flowboard-test');
  if (!('sub' in overrides)) jwt = jwt.setSubject('firebase-test-uid');
  if (!('iat' in overrides)) jwt = jwt.setIssuedAt(now);
  if (!('exp' in overrides)) jwt = jwt.setExpirationTime(now + 3600);
  return jwt.sign(privateKey);
}

export function certificateResponse(keys: Array<typeof firebaseKey>): Response {
  return Response.json(Object.fromEntries(keys.map((key) => [key.kid, key.certificate])), {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  });
}
