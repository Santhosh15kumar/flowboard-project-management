-- D1's ALTER COLUMN support does not currently permit dropping NOT NULL.
-- Preserve all user-related rows before replacing users: dropping a parent
-- table can run its ON DELETE CASCADE / SET NULL actions.
-- This marker makes accidental direct re-execution fail before any data changes.
CREATE TABLE __flowboard_firebase_auth_migration_guard (
    applied INTEGER NOT NULL PRIMARY KEY CHECK (applied = 1)
);
INSERT INTO __flowboard_firebase_auth_migration_guard (applied) VALUES (1);

CREATE TABLE __firebase_migration_projects AS SELECT * FROM projects;
CREATE TABLE __firebase_migration_tasks AS SELECT * FROM tasks;
CREATE TABLE __firebase_migration_project_members AS SELECT * FROM project_members;
CREATE TABLE __firebase_migration_task_comments AS SELECT * FROM task_comments;
CREATE TABLE __firebase_migration_activity_logs AS SELECT * FROM activity_logs;
CREATE TABLE __firebase_migration_users_sequence AS
    SELECT seq FROM sqlite_sequence WHERE name = 'users';

CREATE TABLE __firebase_migration_users_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    firebase_uid TEXT UNIQUE
);

INSERT INTO __firebase_migration_users_new
    (id, name, email, password_hash, created_at, updated_at)
SELECT id, name, email, password_hash, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE __firebase_migration_users_new RENAME TO users;

INSERT INTO projects (id, name, description, owner_id, created_at, updated_at)
SELECT id, name, description, owner_id, created_at, updated_at
FROM __firebase_migration_projects;

INSERT INTO tasks
    (id, project_id, title, description, status, priority, assigned_to, due_date, position, created_at, updated_at)
SELECT id, project_id, title, description, status, priority, assigned_to, due_date, position, created_at, updated_at
FROM __firebase_migration_tasks;

INSERT INTO project_members (id, project_id, user_id, role, joined_at)
SELECT id, project_id, user_id, role, joined_at
FROM __firebase_migration_project_members;

INSERT INTO task_comments (id, task_id, user_id, content, created_at, updated_at)
SELECT id, task_id, user_id, content, created_at, updated_at
FROM __firebase_migration_task_comments;

INSERT INTO activity_logs (id, project_id, task_id, user_id, action_type, details, created_at)
SELECT id, project_id, task_id, user_id, action_type, details, created_at
FROM __firebase_migration_activity_logs;

-- Restore the users AUTOINCREMENT high-water mark, including previously deleted IDs.
INSERT INTO sqlite_sequence (name, seq)
SELECT 'users', MAX(seq)
FROM __firebase_migration_users_sequence
WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'users')
HAVING COUNT(*) > 0;

UPDATE sqlite_sequence
SET seq = MAX(seq, COALESCE((SELECT MAX(seq) FROM __firebase_migration_users_sequence), seq))
WHERE name = 'users';

DROP TABLE __firebase_migration_projects;
DROP TABLE __firebase_migration_tasks;
DROP TABLE __firebase_migration_project_members;
DROP TABLE __firebase_migration_task_comments;
DROP TABLE __firebase_migration_activity_logs;
DROP TABLE __firebase_migration_users_sequence;
