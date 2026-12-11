import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFirebaseCertificateCacheForTests } from '../src/auth/firebase-id-token.js';
import type { Env } from '../src/env.js';
import worker from '../src/index.js';
import { certificateResponse, firebaseKey, firebaseToken } from './firebase-token-fixture.js';

const db = env.DB;
const workerEnv = env as unknown as Env;
let ownerId = 0;
let memberId = 0;
let outsiderId = 0;
let projectId = 0;
let taskId = 0;
let ownerToken = '';
let outsiderToken = '';

async function tokenFor(id: number, email: string, emailVerified = true): Promise<string> {
  const user = await db.prepare('SELECT firebase_uid FROM users WHERE id = ?').bind(id).first<{ firebase_uid: string }>();
  if (!user) throw new Error('Test user is missing Firebase UID');
  return firebaseToken({ sub: user.firebase_uid, email, email_verified: emailVerified }, firebaseKey);
}

async function request(path: string, method = 'GET', body?: unknown, token = ownerToken): Promise<Response> {
  return worker.fetch(new Request(`https://flowboard.test${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), workerEnv, {} as ExecutionContext);
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return response.json() as Promise<Record<string, unknown>>;
}

async function seedUser(name: string, email: string): Promise<number> {
  const result = await db.prepare('INSERT INTO users (name, email, password_hash, firebase_uid) VALUES (?, ?, ?, ?)')
    .bind(name, email, 'test-only-hash', `test-uid-${email}`).run();
  return Number(result.meta.last_row_id);
}

async function createProject(owner: number, name = 'Project Alpha'): Promise<number> {
  const result = await db.prepare('INSERT INTO projects (name, description, owner_id) VALUES (?, ?, ?)')
    .bind(name, null, owner).run();
  return Number(result.meta.last_row_id);
}

async function createTask(project: number, title: string, overrides: Record<string, unknown> = {}): Promise<number> {
  const result = await db.prepare(`INSERT INTO tasks (project_id, title, description, status, priority, assigned_to, due_date, position)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(project, title, overrides.description ?? null, overrides.status ?? 'todo', overrides.priority ?? 'medium',
      overrides.assigned_to ?? null, overrides.due_date ?? null, overrides.position ?? 0).run();
  return Number(result.meta.last_row_id);
}

beforeEach(async () => {
  resetFirebaseCertificateCacheForTests();
  vi.stubGlobal('fetch', vi.fn(async () => certificateResponse([firebaseKey])));
  await db.prepare(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    password_hash TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    firebase_uid TEXT UNIQUE
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT, owner_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','done')),
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
    assigned_to INTEGER, due_date TEXT, position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS project_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
    joined_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(project_id,user_id),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS task_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL, user_id INTEGER NOT NULL, content TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, task_id INTEGER, user_id INTEGER,
    action_type TEXT NOT NULL, details TEXT CHECK(details IS NULL OR json_valid(details)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  )`).run();

  await db.batch([
    db.prepare('DELETE FROM activity_logs'),
    db.prepare('DELETE FROM task_comments'),
    db.prepare('DELETE FROM tasks'),
    db.prepare('DELETE FROM project_members'),
    db.prepare('DELETE FROM projects'),
    db.prepare('DELETE FROM users'),
  ]);
  ownerId = await seedUser('Owner User', 'owner@example.test');
  memberId = await seedUser('Member User', 'member@example.test');
  outsiderId = await seedUser('Outside User', 'outside@example.test');
  projectId = await createProject(ownerId);
  taskId = await createTask(projectId, 'Initial Task', { due_date: '2000-01-01' });
  ownerToken = await tokenFor(ownerId, 'owner@example.test');
  outsiderToken = await tokenFor(outsiderId, 'outside@example.test');
});

describe('FlowBoard project, task, member, comment and activity APIs', () => {
  it('creates, lists, reads, updates and deletes projects with owner permissions', async () => {
    const created = await request('/api/projects', 'POST', { name: '  Beta  ', description: '  Details  ' });
    expect(created.status).toBe(201);
    const project = (await json(created)).data as { project: { id: number; name: string; description: string; owner_id: number } };
    expect(project.project).toMatchObject({ name: 'Beta', description: 'Details', owner_id: ownerId });
    expect((await request('/api/projects')).status).toBe(200);
    expect((await request(`/api/projects/${project.project.id}`)).status).toBe(200);
    expect((await request(`/api/projects/${project.project.id}`, 'PUT', { name: 'Beta Updated' })).status).toBe(200);
    expect((await request(`/api/projects/${project.project.id}`, 'PUT', { name: 'Tamper' }, outsiderToken)).status).toBe(404);
    expect((await request(`/api/projects/${project.project.id}`, 'DELETE', undefined, outsiderToken)).status).toBe(404);
    expect((await request(`/api/projects/${project.project.id}`, 'DELETE')).status).toBe(200);
    expect((await request(`/api/projects/${project.project.id}`, 'GET', undefined, outsiderToken)).status).toBe(404);
  });

  it('rejects invalid project input and updates without supported fields', async () => {
    expect((await request('/api/projects', 'POST', { name: '   ' })).status).toBe(400);
    expect((await request(`/api/projects/${projectId}`, 'PUT', {})).status).toBe(400);
    expect((await request('/api/projects/0')).status).toBe(400);
  });

  it('creates and updates tasks, and records task activity atomically', async () => {
    const created = await request(`/api/projects/${projectId}/tasks`, 'POST', {
      title: ' New Task ', priority: 'high', due_date: '2028-02-29', position: 3,
    });
    expect(created.status).toBe(201);
    const task = (await json(created)).data as { id: number; title: string; status: string; priority: string };
    expect(task).toMatchObject({ title: 'New Task', status: 'todo', priority: 'high' });
    const updated = await request(`/api/tasks/${task.id}`, 'PUT', { status: 'in_progress', title: 'Renamed' });
    expect(updated.status).toBe(200);
    expect((await json(updated)).data).toMatchObject({ title: 'Renamed', status: 'in_progress' });
    const events = await db.prepare('SELECT action_type FROM activity_logs WHERE task_id = ? ORDER BY id').bind(task.id).all<{ action_type: string }>();
    expect(events.results.map((event) => event.action_type)).toEqual(['task_created', 'task_status_changed', 'task_updated']);
  });

  it('validates task fields and enforces project ownership', async () => {
    expect((await request(`/api/projects/${projectId}/tasks`, 'POST', { title: 'x'.repeat(201) })).status).toBe(400);
    expect((await request(`/api/projects/${projectId}/tasks`, 'POST', { title: 'valid', priority: 'urgent' })).status).toBe(400);
    expect((await request(`/api/projects/${projectId}/tasks`, 'POST', { title: 'valid', due_date: '2027-02-29' })).status).toBe(400);
    expect((await request(`/api/projects/${projectId}/tasks`, 'POST', { title: 'valid' }, outsiderToken)).status).toBe(404);
    expect((await request(`/api/tasks/${taskId}`, 'GET', undefined, outsiderToken)).status).toBe(404);
    expect((await request(`/api/tasks/${taskId}`, 'PUT', { title: 'tamper' }, outsiderToken)).status).toBe(404);
    expect((await request(`/api/tasks/${taskId}`, 'DELETE', undefined, outsiderToken)).status).toBe(404);
  });

  it('filters, sorts and paginates project tasks', async () => {
    await createTask(projectId, 'Alpha', { status: 'todo', priority: 'low', position: 1 });
    await createTask(projectId, 'Beta', { status: 'done', priority: 'high', position: 2 });
    const response = await request(`/api/projects/${projectId}/tasks?search=a&status=todo&priority=low&sortBy=title&sortOrder=DESC&page=1&limit=1`);
    const data = (await json(response)).data as { tasks: Array<{ title: string }>; pagination: { currentPage: number; pageSize: number; totalItems: number; totalPages: number } };
    expect(data.tasks.map((task) => task.title)).toEqual(['Alpha']);
    expect(data.pagination).toEqual({ currentPage: 1, pageSize: 1, totalItems: 1, totalPages: 1 });
    const pageTwo = (await json(await request(`/api/projects/${projectId}/tasks?sortBy=title&sortOrder=ASC&page=2&limit=1`))).data as {
      tasks: Array<{ title: string }>;
      pagination: { currentPage: number; pageSize: number; totalItems: number; totalPages: number };
    };
    expect(pageTwo.tasks[0]?.title).toBe('Beta');
    expect(pageTwo.pagination).toEqual({ currentPage: 2, pageSize: 1, totalItems: 3, totalPages: 3 });
    expect((await request(`/api/projects/${projectId}/tasks?status=unknown`)).status).toBe(400);
    expect((await request(`/api/projects/${projectId}/tasks?limit=101`)).status).toBe(400);
    expect((await request(`/api/projects/${projectId}/tasks?sortBy=owner_id`)).status).toBe(400);
  });

  it('validates project-member task assignments and filters by assignee', async () => {
    await request(`/api/projects/${projectId}/members`, 'POST', { user_id: memberId });
    await db.prepare('UPDATE tasks SET assigned_to = ? WHERE id = ?').bind(memberId, taskId).run();
    const filtered = (await json(await request(`/api/projects/${projectId}/tasks?assigned_to=${memberId}`))).data as { tasks: Array<{ id: number; assigned_to: number }> };
    expect(filtered.tasks).toEqual([expect.objectContaining({ id: taskId, assigned_to: memberId })]);
    expect((await request(`/api/projects/${projectId}/tasks`, 'POST', { title: 'Invalid assignee', assigned_to: outsiderId })).status).toBe(400);
  });

  it('lists, reads and deletes tasks while logging deletion before the task link is cleared', async () => {
    const listed = await request(`/api/projects/${projectId}/tasks`);
    expect((await json(listed)).data).toMatchObject({ tasks: expect.any(Array), pagination: expect.any(Object) });
    expect((await request(`/api/tasks/${taskId}`)).status).toBe(200);
    expect((await request(`/api/tasks/${taskId}`, 'DELETE')).status).toBe(200);
    const event = await db.prepare("SELECT task_id, action_type, details FROM activity_logs WHERE action_type = 'task_deleted'").first<{ task_id: number | null; action_type: string; details: string }>();
    expect(event?.task_id).toBeNull();
    expect(JSON.parse(event?.details ?? '{}')).toMatchObject({ deleted_task_id: taskId, title: 'Initial Task' });
  });

  it('adds, lists and removes project members and clears their task assignments', async () => {
    const add = await request(`/api/projects/${projectId}/members`, 'POST', { user_id: memberId });
    expect(add.status).toBe(201);
    expect((await json(add)).data).toMatchObject({ member: { user_id: memberId, role: 'member' } });
    await db.prepare('UPDATE tasks SET assigned_to = ? WHERE id = ?').bind(memberId, taskId).run();
    expect((await json(await request(`/api/projects/${projectId}/members`))).data).toMatchObject({ members: expect.any(Array) });
    expect((await request(`/api/projects/${projectId}/members/${memberId}`, 'DELETE')).status).toBe(200);
    const task = await db.prepare('SELECT assigned_to FROM tasks WHERE id = ?').bind(taskId).first<{ assigned_to: number | null }>();
    expect(task?.assigned_to).toBeNull();
    const event = await db.prepare("SELECT action_type FROM activity_logs WHERE action_type LIKE 'member_%' ORDER BY id").all<{ action_type: string }>();
    expect(event.results.map((row) => row.action_type)).toEqual(['member_added', 'member_removed']);
  });

  it('rejects invalid, duplicate and unauthorized member operations', async () => {
    expect((await request(`/api/projects/${projectId}/members`, 'POST', { user_id: ownerId })).status).toBe(409);
    expect((await request(`/api/projects/${projectId}/members`, 'POST', { user_id: 999999 })).status).toBe(404);
    await request(`/api/projects/${projectId}/members`, 'POST', { user_id: memberId });
    expect((await request(`/api/projects/${projectId}/members`, 'POST', { user_id: memberId })).status).toBe(409);
    expect((await request(`/api/projects/${projectId}/members`, 'GET', undefined, outsiderToken)).status).toBe(404);
    expect((await request(`/api/projects/${projectId}/members`, 'POST', { user_id: outsiderId }, outsiderToken)).status).toBe(404);
    expect((await request(`/api/projects/${projectId}/members/${ownerId}`, 'DELETE')).status).toBe(409);
    expect((await request(`/api/projects/${projectId}/members/${memberId}`, 'DELETE', undefined, outsiderToken)).status).toBe(404);
  });

  it('creates, lists, edits and deletes comments and writes matching activity', async () => {
    const added = await request(`/api/projects/${projectId}/tasks/${taskId}/comments`, 'POST', { content: '  first note  ' });
    expect(added.status).toBe(201);
    const comment = (await json(added)).data as { comment: { id: number; user_id: number; author_name: string; content: string } };
    expect(comment.comment).toMatchObject({ user_id: ownerId, author_name: 'Owner User', content: 'first note' });
    expect((await json(await request(`/api/projects/${projectId}/tasks/${taskId}/comments`))).data).toMatchObject({ comments: [comment.comment] });
    expect((await request(`/api/projects/${projectId}/tasks/${taskId}/comments/${comment.comment.id}`, 'PUT', { content: 'edited note' })).status).toBe(200);
    expect((await request(`/api/projects/${projectId}/tasks/${taskId}/comments/${comment.comment.id}`, 'DELETE')).status).toBe(200);
    const logs = await db.prepare("SELECT action_type FROM activity_logs WHERE action_type LIKE 'comment_%' ORDER BY id").all<{ action_type: string }>();
    expect(logs.results.map((row) => row.action_type)).toEqual(['comment_added', 'comment_updated', 'comment_deleted']);
  });

  it('validates comment content and enforces comment-author permissions', async () => {
    expect((await request(`/api/projects/${projectId}/tasks/${taskId}/comments`, 'POST', { content: '  ' })).status).toBe(400);
    expect((await request(`/api/projects/${projectId}/tasks/${taskId}/comments`, 'POST', { content: 'x'.repeat(5001) })).status).toBe(400);
    const result = await db.prepare('INSERT INTO task_comments (task_id,user_id,content) VALUES (?,?,?)')
      .bind(taskId, memberId, 'member authored').run();
    expect((await request(`/api/projects/${projectId}/tasks/${taskId}/comments/${result.meta.last_row_id}`, 'PUT', { content: 'hijack' })).status).toBe(403);
    expect((await request(`/api/projects/${projectId}/tasks/${taskId}/comments/${result.meta.last_row_id}`, 'DELETE')).status).toBe(403);
    expect((await request(`/api/projects/${projectId}/tasks/${taskId}/comments`, 'GET', undefined, outsiderToken)).status).toBe(404);
  });

  it('returns dashboard statistics and owner-only activity history', async () => {
    await createTask(projectId, 'Completed', { status: 'done', due_date: '2000-01-01' });
    const stats = (await json(await request('/api/dashboard/stats'))).data as Record<string, number>;
    expect(stats).toMatchObject({ totalProjects: 1, totalTasks: 2, todoTasks: 1, completedTasks: 1, overdueTasks: 1 });
    const activity = await request(`/api/projects/${projectId}/activity`);
    expect(activity.status).toBe(200);
    expect((await json(activity)).data).toEqual(expect.any(Array));
    expect((await request(`/api/projects/${projectId}/activity`, 'GET', undefined, outsiderToken)).status).toBe(404);
  });

  it('requires a valid JWT for all protected Phase 3 routes', async () => {
    const response = await request(`/api/projects/${projectId}/tasks`, 'GET', undefined, '');
    expect(response.status).toBe(401);
    expect((await json(response)).message).toBe('Authentication token is required');
  });

  it('blocks unverified linked users across every protected API group while verified access remains available', async () => {
    const unverifiedToken = await tokenFor(ownerId, 'owner@example.test', false);
    const protectedPaths = [
      '/api/auth/me',
      '/api/dashboard/stats',
      '/api/projects',
      `/api/projects/${projectId}`,
      `/api/projects/${projectId}/members`,
      `/api/projects/${projectId}/activity`,
      `/api/projects/${projectId}/tasks`,
      `/api/tasks/${taskId}`,
      `/api/projects/${projectId}/tasks/${taskId}/comments`,
    ];
    const expectedMessage = 'Verify your email address to continue using FlowBoard.';

    for (const path of protectedPaths) {
      const response = await request(path, 'GET', undefined, unverifiedToken);
      expect(response.status, path).toBe(403);
      expect(await json(response), path).toMatchObject({
        success: false,
        code: 'EMAIL_VERIFICATION_REQUIRED',
        message: expectedMessage,
      });
    }

    for (const path of [
      '/api/auth/me',
      '/api/dashboard/stats',
      '/api/projects',
      `/api/projects/${projectId}/members`,
      `/api/projects/${projectId}/activity`,
      `/api/projects/${projectId}/tasks`,
      `/api/tasks/${taskId}`,
      `/api/projects/${projectId}/tasks/${taskId}/comments`,
    ]) {
      expect((await request(path)).status, path).toBe(200);
    }
  });
});
