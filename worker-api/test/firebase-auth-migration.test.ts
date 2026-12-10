import { env } from 'cloudflare:workers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import migrationSql from '../migrations/0001_firebase_auth.sql?raw';

const database = env.DB;
const suffix = 'firebase_migration_fixture';
const tableNames = {
  users: `${suffix}_users`,
  projects: `${suffix}_projects`,
  tasks: `${suffix}_tasks`,
  project_members: `${suffix}_project_members`,
  task_comments: `${suffix}_task_comments`,
  activity_logs: `${suffix}_activity_logs`,
};
const backupNames = [
  '__flowboard_firebase_auth_migration_guard',
  '__firebase_migration_projects',
  '__firebase_migration_tasks',
  '__firebase_migration_project_members',
  '__firebase_migration_task_comments',
  '__firebase_migration_activity_logs',
  '__firebase_migration_users_sequence',
  '__firebase_migration_users_new',
];

function fixtureMigrationSql(): string {
  let sql = migrationSql;
  for (const [tableName, fixtureName] of Object.entries(tableNames)) {
    sql = sql.replaceAll(new RegExp(`\\b${tableName}\\b`, 'gu'), fixtureName);
  }
  return sql;
}

beforeAll(async () => {
  for (const table of [
    ...Object.values(tableNames).slice(1),
    ...backupNames,
    tableNames.users,
  ]) {
    await database.prepare(`DROP TABLE IF EXISTS ${table}`).run();
  }

  await database.prepare(`CREATE TABLE ${tableNames.users} (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await database.prepare(`CREATE TABLE ${tableNames.projects} (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT,
    owner_id INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES ${tableNames.users}(id) ON DELETE CASCADE
  )`).run();
  await database.prepare(`CREATE TABLE ${tableNames.tasks} (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, title TEXT NOT NULL,
    description TEXT, status TEXT NOT NULL DEFAULT 'todo', priority TEXT NOT NULL DEFAULT 'medium',
    assigned_to INTEGER, due_date TEXT, position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES ${tableNames.projects}(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_to) REFERENCES ${tableNames.users}(id) ON DELETE SET NULL
  )`).run();
  await database.prepare(`CREATE TABLE ${tableNames.project_members} (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
    role TEXT NOT NULL DEFAULT 'member', joined_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (project_id, user_id),
    FOREIGN KEY (project_id) REFERENCES ${tableNames.projects}(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES ${tableNames.users}(id) ON DELETE CASCADE
  )`).run();
  await database.prepare(`CREATE TABLE ${tableNames.task_comments} (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
    content TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (task_id) REFERENCES ${tableNames.tasks}(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES ${tableNames.users}(id) ON DELETE CASCADE
  )`).run();
  await database.prepare(`CREATE TABLE ${tableNames.activity_logs} (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, task_id INTEGER,
    user_id INTEGER, action_type TEXT NOT NULL, details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES ${tableNames.projects}(id) ON DELETE CASCADE,
    FOREIGN KEY (task_id) REFERENCES ${tableNames.tasks}(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES ${tableNames.users}(id) ON DELETE SET NULL
  )`).run();
  await database.prepare(`CREATE INDEX idx_${suffix}_projects_owner ON ${tableNames.projects}(owner_id)`).run();
  await database.prepare(`CREATE INDEX idx_${suffix}_tasks_project ON ${tableNames.tasks}(project_id)`).run();
  await database.prepare(`CREATE INDEX idx_${suffix}_tasks_assigned ON ${tableNames.tasks}(assigned_to)`).run();
  await database.prepare(`CREATE INDEX idx_${suffix}_members_user ON ${tableNames.project_members}(user_id)`).run();
  await database.prepare(`CREATE INDEX idx_${suffix}_comments_task ON ${tableNames.task_comments}(task_id)`).run();
  await database.prepare(`CREATE INDEX idx_${suffix}_activity_project_created
    ON ${tableNames.activity_logs}(project_id, created_at)`).run();
});

beforeEach(async () => {
  for (const table of Object.values(tableNames).slice(1)) {
    await database.prepare(`DELETE FROM ${table}`).run();
  }
  await database.prepare(`DELETE FROM ${tableNames.users}`).run();
});

afterAll(async () => {
  for (const table of [
    ...Object.values(tableNames).slice(1),
    ...backupNames,
    tableNames.users,
  ]) {
    await database.prepare(`DROP TABLE IF EXISTS ${table}`).run();
  }
});

describe('Firebase user schema migration', () => {
  it('preserves user IDs, password hashes, dependent rows, and foreign keys while allowing passwordless Firebase users', async () => {
    await database.prepare(`INSERT INTO ${tableNames.users}
      (id, name, email, password_hash) VALUES (73, 'Existing User', 'existing@example.test', 'existing-hash')`).run();
    await database.prepare(`INSERT INTO ${tableNames.users}
      (id, name, email, password_hash) VALUES (99, 'Deleted User', 'deleted@example.test', 'deleted-hash')`).run();
    await database.prepare(`DELETE FROM ${tableNames.users} WHERE id = 99`).run();
    await database.prepare(`INSERT INTO ${tableNames.projects} (id, name, owner_id) VALUES (10, 'Project', 73)`).run();
    await database.prepare(`INSERT INTO ${tableNames.tasks}
      (id, project_id, title, assigned_to) VALUES (15, 10, 'Task', 73)`).run();
    await database.prepare(`INSERT INTO ${tableNames.project_members}
      (id, project_id, user_id) VALUES (20, 10, 73)`).run();
    await database.prepare(`INSERT INTO ${tableNames.task_comments}
      (id, task_id, user_id, content) VALUES (25, 15, 73, 'Comment')`).run();
    await database.prepare(`INSERT INTO ${tableNames.activity_logs}
      (id, project_id, task_id, user_id, action_type) VALUES (30, 10, 15, 73, 'task_created')`).run();

    const tablesBeforeMigration = [
      tableNames.projects,
      tableNames.tasks,
      tableNames.project_members,
      tableNames.task_comments,
      tableNames.activity_logs,
    ];
    const rowsBeforeMigration = await Promise.all(tablesBeforeMigration.map(async (table) =>
      (await database.prepare(`SELECT * FROM ${table} ORDER BY id`).all()).results,
    ));

    const statements = fixtureMigrationSql()
      .split(';')
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    await database.batch(statements.map((statement) => database.prepare(statement)));

    const existing = await database.prepare(`SELECT id, password_hash, firebase_uid
      FROM ${tableNames.users} WHERE id = 73`)
      .first<{ id: number; password_hash: string; firebase_uid: string | null }>();
    expect(existing).toEqual({ id: 73, password_hash: 'existing-hash', firebase_uid: null });
    const rowsAfterMigration = await Promise.all(tablesBeforeMigration.map(async (table) =>
      (await database.prepare(`SELECT * FROM ${table} ORDER BY id`).all()).results,
    ));
    expect(rowsAfterMigration).toEqual(rowsBeforeMigration);

    await database.prepare(`INSERT INTO ${tableNames.users} (name, email, firebase_uid)
      VALUES ('Firebase User', 'firebase@example.test', 'firebase-uid-1')`).run();
    const passwordless = await database.prepare(`SELECT id, password_hash, firebase_uid
      FROM ${tableNames.users} WHERE firebase_uid = 'firebase-uid-1'`)
      .first<{ id: number; password_hash: string | null; firebase_uid: string }>();
    expect(passwordless).toEqual({ id: 100, password_hash: null, firebase_uid: 'firebase-uid-1' });

    await expect(database.prepare(`INSERT INTO ${tableNames.users} (name, email)
      VALUES ('Duplicate email', 'existing@example.test')`).run()).rejects.toThrow();

    await expect(database.prepare(`INSERT INTO ${tableNames.users} (name, email, firebase_uid)
      VALUES ('Duplicate', 'duplicate@example.test', 'firebase-uid-1')`).run()).rejects.toThrow();

    await database.prepare(`UPDATE ${tableNames.users} SET firebase_uid = 'linked-existing-uid' WHERE id = 73`).run();
    await expect(database.batch(statements.map((statement) => database.prepare(statement)))).rejects.toThrow();
    const firebaseUidAfterReapply = await database.prepare(`SELECT firebase_uid
      FROM ${tableNames.users} WHERE id = 73`).first<{ firebase_uid: string | null }>();
    expect(firebaseUidAfterReapply?.firebase_uid).toBe('linked-existing-uid');

    const preservedCounts = await Promise.all([
      database.prepare(`SELECT COUNT(*) AS count FROM ${tableNames.projects} WHERE owner_id = 73`).first<{ count: number }>(),
      database.prepare(`SELECT COUNT(*) AS count FROM ${tableNames.tasks} WHERE assigned_to = 73`).first<{ count: number }>(),
      database.prepare(`SELECT COUNT(*) AS count FROM ${tableNames.project_members} WHERE user_id = 73`).first<{ count: number }>(),
      database.prepare(`SELECT COUNT(*) AS count FROM ${tableNames.task_comments} WHERE user_id = 73`).first<{ count: number }>(),
      database.prepare(`SELECT COUNT(*) AS count FROM ${tableNames.activity_logs} WHERE user_id = 73`).first<{ count: number }>(),
    ]);
    expect(preservedCounts.map((row) => row?.count)).toEqual([1, 1, 1, 1, 1]);
    const preservedIndexes = await database.prepare(`SELECT name FROM sqlite_schema
      WHERE type = 'index' AND name LIKE ? ORDER BY name`).bind(`idx_${suffix}_%`).all<{ name: string }>();
    expect(preservedIndexes.results.map(({ name }) => name)).toEqual([
      `idx_${suffix}_activity_project_created`,
      `idx_${suffix}_comments_task`,
      `idx_${suffix}_members_user`,
      `idx_${suffix}_projects_owner`,
      `idx_${suffix}_tasks_assigned`,
      `idx_${suffix}_tasks_project`,
    ]);
    expect(await database.prepare(`SELECT name FROM sqlite_schema
      WHERE type = 'trigger' AND tbl_name = ?`).bind(tableNames.users).all()).toMatchObject({ results: [] });
    expect(await database.prepare(`PRAGMA foreign_key_check`).all()).toMatchObject({ results: [] });
  });
});
