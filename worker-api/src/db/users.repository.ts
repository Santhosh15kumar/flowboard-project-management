import type { Env } from '../env.js';

export interface UserRecord {
  id: number;
  name: string;
  email: string;
  password_hash: string | null;
  firebase_uid: string | null;
}

export class UserProvisionConflictError extends Error {
  constructor() {
    super('This email or Firebase account is already linked to another FlowBoard user');
    this.name = 'UserProvisionConflictError';
  }
}

export class VerifiedEmailRequiredError extends Error {
  constructor() {
    super('Verify your Firebase email address before creating or linking a FlowBoard profile');
    this.name = 'VerifiedEmailRequiredError';
  }
}

export async function findUserByEmail(
  db: D1Database,
  email: string,
): Promise<UserRecord | null> {
  return db
    .prepare('SELECT id, name, email, password_hash, firebase_uid FROM users WHERE email = ? LIMIT 1')
    .bind(email)
    .first<UserRecord>();
}

export async function findUserByFirebaseUid(db: D1Database, uid: string): Promise<UserRecord | null> {
  return db.prepare('SELECT id, name, email, password_hash, firebase_uid FROM users WHERE firebase_uid = ? LIMIT 1')
    .bind(uid).first<UserRecord>();
}

async function findUserById(db: D1Database, id: number): Promise<UserRecord | null> {
  return db.prepare('SELECT id, name, email, password_hash, firebase_uid FROM users WHERE id = ? LIMIT 1')
    .bind(id).first<UserRecord>();
}

function isUniqueUserConflict(error: unknown): boolean {
  return error instanceof Error && /unique constraint failed:\s*users\.(?:email|firebase_uid)/i.test(error.message);
}

/**
 * Resolve an existing UID, link an existing email only after the caller has
 * verified the Firebase email, or create a passwordless D1 profile. Conditional
 * writes plus unique constraints make concurrent provisioning fail closed.
 */
export async function provisionFirebaseUser(
  db: D1Database,
  input: { uid: string; email: string; emailVerified: boolean; name: string },
): Promise<UserRecord> {
  const email = input.email.trim().toLowerCase();
  const linked = await findUserByFirebaseUid(db, input.uid);
  if (linked) {
    // Existing UID mappings remain usable, but an unverified changed email is
    // never allowed to alter the established D1 profile.
    if (!input.emailVerified) return linked;
    // A UID is the durable identity. Update its email only from a verified token;
    // unique conflicts are surfaced instead of silently merging accounts.
    if (linked.email.toLowerCase() !== email) {
      try {
        await db.prepare(`UPDATE users SET email = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND firebase_uid = ?`).bind(email, linked.id, input.uid).run();
      } catch (error) {
        if (isUniqueUserConflict(error)) throw new UserProvisionConflictError();
        throw error;
      }
    }
    const refreshed = await findUserByFirebaseUid(db, input.uid);
    if (!refreshed) throw new UserProvisionConflictError();
    return refreshed;
  }

  if (!input.emailVerified) throw new VerifiedEmailRequiredError();

  const existingEmail = await findUserByEmail(db, email);
  if (existingEmail) {
    if (existingEmail.firebase_uid !== null) throw new UserProvisionConflictError();
    try {
      await db.prepare(`UPDATE users SET firebase_uid = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND email = ? AND firebase_uid IS NULL`)
        .bind(input.uid, existingEmail.id, existingEmail.email).run();
    } catch (error) {
      if (!isUniqueUserConflict(error)) throw error;
    }
    const afterLink = await findUserByFirebaseUid(db, input.uid);
    if (afterLink) return afterLink;
    throw new UserProvisionConflictError();
  }

  try {
    const inserted = await db.prepare(`INSERT INTO users (name, email, password_hash, firebase_uid)
      VALUES (?, ?, NULL, ?)`).bind(input.name, email, input.uid).run();
    const id = inserted.meta.last_row_id;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
      throw new Error('User insert did not return a valid ID');
    }
    const created = await findUserById(db, id);
    if (created) return created;
  } catch (error) {
    if (!isUniqueUserConflict(error)) throw error;
  }

  // Another request may have provisioned the same UID while this request ran.
  const afterRace = await findUserByFirebaseUid(db, input.uid);
  if (afterRace) return afterRace;
  throw new UserProvisionConflictError();
}

// Keep the repository's Worker binding dependency explicit at its call sites.
export function usersDatabase(env: Env): D1Database {
  return env.DB;
}
