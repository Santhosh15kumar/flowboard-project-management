import type { AuthClaims } from '../auth/jwt.js';
import type { Env } from '../env.js';
import { readJson } from './auth.js';

type JsonObject = Record<string, unknown>;
type SqlValue = string | number | null;
type TaskStatus = 'todo' | 'in_progress' | 'done';
type TaskPriority = 'low' | 'medium' | 'high';

const statuses: TaskStatus[] = ['todo', 'in_progress', 'done'];
const priorities: TaskPriority[] = ['low', 'medium', 'high'];
const taskSortFields = ['created_at', 'due_date', 'priority', 'title'] as const;

function json(success: boolean, message?: string, data?: unknown, status = 200): Response {
  return Response.json({ success, ...(message ? { message } : {}), ...(data === undefined ? {} : { data }) }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function fail(message: string, status: number): Response {
  return json(false, message, undefined, status);
}

function parseId(value: string | undefined): number | null {
  if (!value || !/^\d+$/u.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function isUniqueConstraint(error: unknown, tableColumn: string): boolean {
  return error instanceof Error && error.message.toLowerCase().includes(`unique constraint failed: ${tableColumn}`);
}

function activityAfterSuccessfulWrite(
  db: D1Database,
  projectId: number,
  taskId: number | null,
  userId: number,
  action: string,
  details: Record<string, unknown>,
): D1PreparedStatement {
  return db.prepare(`INSERT INTO activity_logs (project_id, task_id, user_id, action_type, details)
    SELECT ?, ?, ?, ?, ? WHERE changes() > 0`)
    .bind(projectId, taskId, userId, action, JSON.stringify(details));
}

async function ownsProject(db: D1Database, projectId: number, userId: number): Promise<boolean> {
  const row = await db.prepare('SELECT id FROM projects WHERE id = ? AND owner_id = ?')
    .bind(projectId, userId).first<{ id: number }>();
  return row !== null;
}

async function ownedTask(db: D1Database, taskId: number, userId: number): Promise<Record<string, unknown> | null> {
  return db.prepare(`SELECT t.* FROM tasks t
    INNER JOIN projects p ON p.id = t.project_id
    WHERE t.id = ? AND p.owner_id = ? LIMIT 1`).bind(taskId, userId).first<Record<string, unknown>>();
}

function requireObject(body: JsonObject | null): body is JsonObject {
  return body !== null;
}

async function projects(request: Request, env: Env, user: AuthClaims): Promise<Response | null> {
  const db = env.DB;
  const path = new URL(request.url).pathname;
  if (path === '/api/projects' || path === '/api/projects/') {
    if (request.method === 'GET') {
      const result = await db.prepare('SELECT * FROM projects WHERE owner_id = ? ORDER BY created_at DESC')
        .bind(user.id).all<Record<string, unknown>>();
      return json(true, 'Projects retrieved successfully', { projects: result.results });
    }
    if (request.method === 'POST') {
      const body = await readJson(request);
      if (!requireObject(body) || typeof body.name !== 'string') return fail('Project name is required', 400);
      const name = body.name.trim();
      if (!name) return fail('Project name is required', 400);
      if (body.description !== undefined && typeof body.description !== 'string') return fail('Invalid project description', 400);
      const description = typeof body.description === 'string' ? body.description.trim() || null : null;
      const result = await db.prepare('INSERT INTO projects (name, description, owner_id) VALUES (?, ?, ?)')
        .bind(name, description, user.id).run();
      const project = await db.prepare('SELECT * FROM projects WHERE id = ? AND owner_id = ?')
        .bind(result.meta.last_row_id, user.id).first<Record<string, unknown>>();
      if (!project) return fail('Project could not be retrieved', 500);
      return json(true, 'Project created successfully', { project }, 201);
    }
    return fail('Method not allowed', 405);
  }

  const match = /^\/api\/projects\/([^/]+)$/u.exec(path);
  if (!match) return null;
  const projectId = parseId(match[1]);
  if (projectId === null) return fail('Invalid project ID', 400);

  if (request.method === 'GET') {
    const project = await db.prepare('SELECT * FROM projects WHERE id = ? AND owner_id = ? LIMIT 1')
      .bind(projectId, user.id).first<Record<string, unknown>>();
    return project ? json(true, 'Project retrieved successfully', { project }) : fail('Project not found', 404);
  }
  if (request.method === 'PUT') {
    const body = await readJson(request);
    if (!requireObject(body)) return fail('At least one field is required', 400);
    if (body.name !== undefined && typeof body.name !== 'string') return fail('Project name cannot be empty', 400);
    if (body.description !== undefined && typeof body.description !== 'string') return fail('Invalid project description', 400);
    const name = typeof body.name === 'string' ? body.name.trim() : undefined;
    const description = typeof body.description === 'string' ? body.description.trim() : undefined;
    if (body.name !== undefined && !name) return fail('Project name cannot be empty', 400);
    if (name === undefined && description === undefined) return fail('At least one field is required', 400);
    const result = await db.prepare(`UPDATE projects SET name = COALESCE(?, name),
      description = COALESCE(?, description), updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND owner_id = ?`).bind(name ?? null, description ?? null, projectId, user.id).run();
    if (result.meta.changes === 0) return fail('Project not found', 404);
    const project = await db.prepare('SELECT * FROM projects WHERE id = ? AND owner_id = ?')
      .bind(projectId, user.id).first<Record<string, unknown>>();
    return project ? json(true, 'Project updated successfully', { project }) : fail('Project not found', 404);
  }
  if (request.method === 'DELETE') {
    const result = await db.prepare('DELETE FROM projects WHERE id = ? AND owner_id = ?').bind(projectId, user.id).run();
    return result.meta.changes ? json(true, 'Project deleted successfully') : fail('Project not found', 404);
  }
  return fail('Method not allowed', 405);
}

async function dashboard(env: Env, user: AuthClaims): Promise<Response> {
  const row = await env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM projects WHERE owner_id = ?) AS totalProjects,
    (SELECT COUNT(*) FROM tasks t INNER JOIN projects p ON p.id = t.project_id WHERE p.owner_id = ?) AS totalTasks,
    (SELECT COUNT(*) FROM tasks t INNER JOIN projects p ON p.id = t.project_id WHERE p.owner_id = ? AND t.status = 'todo') AS todoTasks,
    (SELECT COUNT(*) FROM tasks t INNER JOIN projects p ON p.id = t.project_id WHERE p.owner_id = ? AND t.status = 'in_progress') AS inProgressTasks,
    (SELECT COUNT(*) FROM tasks t INNER JOIN projects p ON p.id = t.project_id WHERE p.owner_id = ? AND t.status = 'done') AS completedTasks,
    (SELECT COUNT(*) FROM tasks t INNER JOIN projects p ON p.id = t.project_id
      WHERE p.owner_id = ? AND t.status != 'done' AND t.due_date < date('now')) AS overdueTasks`)
    .bind(user.id, user.id, user.id, user.id, user.id, user.id)
    .first<Record<string, number>>();
  if (!row) return fail('Failed to retrieve dashboard statistics', 500);
  return json(true, undefined, {
    totalProjects: Number(row.totalProjects), totalTasks: Number(row.totalTasks), todoTasks: Number(row.todoTasks),
    inProgressTasks: Number(row.inProgressTasks), completedTasks: Number(row.completedTasks), overdueTasks: Number(row.overdueTasks),
  });
}

function validDueDate(value: unknown): value is string | null {
  if (value === null || value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function validateAssignee(db: D1Database, projectId: number, assignedTo: unknown): Promise<Response | null> {
  if (assignedTo === undefined || assignedTo === null) return null;
  if (typeof assignedTo !== 'number' || !Number.isSafeInteger(assignedTo) || assignedTo <= 0) return fail('Invalid assigned user ID', 400);
  const exists = await db.prepare('SELECT id FROM users WHERE id = ?').bind(assignedTo).first<{ id: number }>();
  if (!exists) return fail('Assigned user not found', 400);
  const member = await db.prepare(`SELECT p.id FROM projects p LEFT JOIN project_members pm
    ON pm.project_id = p.id AND pm.user_id = ? WHERE p.id = ? AND (p.owner_id = ? OR pm.user_id IS NOT NULL) LIMIT 1`)
    .bind(assignedTo, projectId, assignedTo).first<{ id: number }>();
  return member ? null : fail('Assigned user must be a member of this project', 400);
}

function queryValue(url: URL, name: string): string | null | false {
  const values = url.searchParams.getAll(name);
  if (values.length > 1) return false;
  return values[0] ?? null;
}

async function tasks(request: Request, env: Env, user: AuthClaims): Promise<Response | null> {
  const db = env.DB;
  const path = new URL(request.url).pathname;
  const listMatch = /^\/api\/projects\/([^/]+)\/tasks$/u.exec(path);
  if (listMatch) {
    const projectId = parseId(listMatch[1]);
    if (projectId === null) return fail('Invalid ID', 400);
    if (!await ownsProject(db, projectId, user.id)) return fail('Project not found', 404);
    if (request.method === 'POST') return createTask(request, env, user, projectId);
    if (request.method !== 'GET') return fail('Method not allowed', 405);
    const url = new URL(request.url);
    const search = queryValue(url, 'search');
    const status = queryValue(url, 'status');
    const priority = queryValue(url, 'priority');
    const assigned = queryValue(url, 'assigned_to');
    const sortBy = queryValue(url, 'sortBy');
    const sortOrder = queryValue(url, 'sortOrder');
    const pageValue = queryValue(url, 'page');
    const limitValue = queryValue(url, 'limit');
    if ([search, status, priority, assigned, sortBy, sortOrder, pageValue, limitValue].includes(false)) return fail('Invalid query parameter', 400);
    if (search !== null && typeof search !== 'string') return fail('Invalid search parameter', 400);
    if (status !== null && (typeof status !== 'string' || !statuses.includes(status as TaskStatus))) return fail('Invalid task status', 400);
    if (priority !== null && (typeof priority !== 'string' || !priorities.includes(priority as TaskPriority))) return fail('Invalid task priority', 400);
    let assignedId: number | undefined;
    if (assigned !== null) {
      assignedId = Number(assigned);
      if (!Number.isSafeInteger(assignedId) || assignedId <= 0) return fail('Invalid assigned user ID', 400);
    }
    if (sortBy !== null && (typeof sortBy !== 'string' || !taskSortFields.includes(sortBy as typeof taskSortFields[number]))) return fail('Invalid sort field', 400);
    if (sortOrder !== null && sortOrder !== 'ASC' && sortOrder !== 'DESC') return fail('Invalid sort order', 400);
    const page = pageValue === null ? 1 : Number(pageValue);
    const limit = limitValue === null ? 10 : Number(limitValue);
    if (!Number.isSafeInteger(page) || page <= 0) return fail('Invalid page number', 400);
    if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 100) return fail('Invalid page size. Limit must be between 1 and 100', 400);

    const where = ['project_id = ?'];
    const bindings: SqlValue[] = [projectId];
    if (search) { where.push('title LIKE ?'); bindings.push(`%${search.trim()}%`); }
    if (status) { where.push('status = ?'); bindings.push(status); }
    if (priority) { where.push('priority = ?'); bindings.push(priority); }
    if (assignedId !== undefined) { where.push('assigned_to = ?'); bindings.push(assignedId); }
    const clause = where.join(' AND ');
    const totalRow = await db.prepare(`SELECT COUNT(*) AS totalItems FROM tasks WHERE ${clause}`).bind(...bindings).first<{ totalItems: number }>();
    const totalItems = Number(totalRow?.totalItems ?? 0);
    const sortField = sortBy ?? 'position';
    const order = sortOrder ?? 'ASC';
    const taskRows = await db.prepare(`SELECT * FROM tasks WHERE ${clause} ORDER BY ${sortField} ${order} LIMIT ? OFFSET ?`)
      .bind(...bindings, limit, (page - 1) * limit).all<Record<string, unknown>>();
    return json(true, undefined, { tasks: taskRows.results, pagination: { currentPage: page, pageSize: limit, totalItems, totalPages: Math.ceil(totalItems / limit) } });
  }

  const taskMatch = /^\/api\/tasks\/([^/]+)$/u.exec(path);
  if (!taskMatch) return null;
  const taskId = parseId(taskMatch[1]);
  if (taskId === null) return fail('Invalid ID', 400);
  if (request.method === 'GET') {
    const task = await ownedTask(db, taskId, user.id);
    return task ? json(true, undefined, task) : fail('Task not found', 404);
  }
  if (request.method === 'PUT') return updateTask(request, env, user, taskId);
  if (request.method === 'DELETE') return deleteTask(env, user, taskId);
  return fail('Method not allowed', 405);
}

async function createTask(request: Request, env: Env, user: AuthClaims, projectId: number): Promise<Response> {
  const body = await readJson(request);
  if (!requireObject(body) || typeof body.title !== 'string' || !body.title.trim()) return fail('Task title is required', 400);
  const title = body.title.trim();
  if (title.length > 200) return fail('Task title cannot exceed 200 characters', 400);
  if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') return fail('Invalid task description', 400);
  if (body.priority !== undefined && !priorities.includes(body.priority as TaskPriority)) return fail('Invalid task priority', 400);
  if (body.due_date !== undefined && !validDueDate(body.due_date)) return fail('Invalid due date. Use YYYY-MM-DD format', 400);
  if (body.position !== undefined && (typeof body.position !== 'number' || !Number.isSafeInteger(body.position))) return fail('Invalid task position', 400);
  const assignError = await validateAssignee(env.DB, projectId, body.assigned_to);
  if (assignError) return assignError;
  const results = await env.DB.batch([env.DB.prepare(`INSERT INTO tasks
    (project_id, title, description, priority, assigned_to, due_date, position)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(projectId, title, typeof body.description === 'string' ? body.description.trim() || null : null,
      body.priority ?? 'medium', body.assigned_to ?? null, body.due_date || null, body.position ?? 0),
    env.DB.prepare(`INSERT INTO activity_logs (project_id, task_id, user_id, action_type, details)
      SELECT ?, last_insert_rowid(), ?, 'task_created', ? WHERE changes() > 0`)
      .bind(projectId, user.id, JSON.stringify({ title, priority: body.priority ?? 'medium' })),
  ]);
  const newTaskId = Number(results[0]?.meta.last_row_id);
  const task = await env.DB.prepare('SELECT * FROM tasks WHERE id = ? AND project_id = ?')
    .bind(newTaskId, projectId).first<Record<string, unknown>>();
  return task ? json(true, 'Task created successfully', task, 201) : fail('Internal server error', 500);
}

async function updateTask(request: Request, env: Env, user: AuthClaims, taskId: number): Promise<Response> {
  const existing = await ownedTask(env.DB, taskId, user.id);
  if (!existing) return fail('Task not found', 404);
  const body = await readJson(request);
  if (!requireObject(body)) return fail('At least one field is required to update', 400);
  if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200)) return fail('Task title must contain 1-200 characters', 400);
  if (body.status !== undefined && !statuses.includes(body.status as TaskStatus)) return fail('Invalid task status', 400);
  if (body.priority !== undefined && !priorities.includes(body.priority as TaskPriority)) return fail('Invalid task priority', 400);
  if (body.due_date !== undefined && !validDueDate(body.due_date)) return fail('Invalid due date. Use YYYY-MM-DD format', 400);
  if (body.position !== undefined && (typeof body.position !== 'number' || !Number.isSafeInteger(body.position))) return fail('Invalid task position', 400);
  if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') return fail('Invalid task description', 400);
  const assignError = await validateAssignee(env.DB, Number(existing.project_id), body.assigned_to);
  if (assignError) return assignError;

  const columns: string[] = [];
  const values: SqlValue[] = [];
  if (body.title !== undefined) { columns.push('title = ?'); values.push((body.title as string).trim()); }
  if (body.description !== undefined) { columns.push('description = ?'); values.push(typeof body.description === 'string' ? body.description.trim() || null : null); }
  if (body.status !== undefined) { columns.push('status = ?'); values.push(body.status as string); }
  if (body.priority !== undefined) { columns.push('priority = ?'); values.push(body.priority as string); }
  if (body.assigned_to !== undefined) { columns.push('assigned_to = ?'); values.push(body.assigned_to as number | null); }
  if (body.due_date !== undefined) { columns.push('due_date = ?'); values.push(body.due_date as string | null || null); }
  if (body.position !== undefined) { columns.push('position = ?'); values.push(body.position as number); }
  if (!columns.length) return fail('At least one field is required to update', 400);
  columns.push('updated_at = CURRENT_TIMESTAMP');
  values.push(taskId);
  const batch: D1PreparedStatement[] = [env.DB.prepare(`UPDATE tasks SET ${columns.join(', ')}
    WHERE id = ? AND EXISTS (SELECT 1 FROM projects WHERE projects.id = tasks.project_id AND projects.owner_id = ?)`)
    .bind(...values.slice(0, -1), taskId, user.id)];
  const projectId = Number(existing.project_id);
  if (body.status !== undefined && body.status !== existing.status) batch.push(activityAfterSuccessfulWrite(env.DB, projectId, taskId, user.id, 'task_status_changed', { old_status: existing.status, new_status: body.status }));
  if (body.assigned_to !== undefined && body.assigned_to !== existing.assigned_to) batch.push(activityAfterSuccessfulWrite(env.DB, projectId, taskId, user.id, 'task_assigned', { old_assigned_to: existing.assigned_to, new_assigned_to: body.assigned_to }));
  batch.push(activityAfterSuccessfulWrite(env.DB, projectId, taskId, user.id, 'task_updated', { updated_fields: Object.keys(body) }));
  await env.DB.batch(batch);
  const task = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first<Record<string, unknown>>();
  return task ? json(true, 'Task updated successfully', task) : fail('Task not found', 404);
}

async function deleteTask(env: Env, user: AuthClaims, taskId: number): Promise<Response> {
  const task = await ownedTask(env.DB, taskId, user.id);
  if (!task) return fail('Task not found', 404);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM tasks WHERE id = ? AND EXISTS
      (SELECT 1 FROM projects WHERE projects.id = tasks.project_id AND projects.owner_id = ?)`)
      .bind(taskId, user.id),
    activityAfterSuccessfulWrite(env.DB, Number(task.project_id), null, user.id, 'task_deleted', { deleted_task_id: taskId, title: task.title }),
  ]);
  return json(true, 'Task deleted successfully');
}

async function members(request: Request, env: Env, user: AuthClaims): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const collection = /^\/api\/projects\/([^/]+)\/members$/u.exec(path);
  const item = /^\/api\/projects\/([^/]+)\/members\/([^/]+)$/u.exec(path);
  if (!collection && !item) return null;
  const projectId = parseId((collection ?? item)?.[1]);
  if (projectId === null) return fail('Invalid project ID', 400);
  if (!await ownsProject(env.DB, projectId, user.id)) return fail('Project not found', 404);
  if (collection && request.method === 'GET') {
    const result = await env.DB.prepare(`SELECT pm.id, pm.project_id, pm.user_id, u.name, u.email, pm.role, pm.joined_at
      FROM project_members pm INNER JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = ? ORDER BY pm.joined_at ASC, pm.id ASC`).bind(projectId).all<Record<string, unknown>>();
    return json(true, undefined, { members: result.results });
  }
  if (collection && request.method === 'POST') {
    const body = await readJson(request);
    const memberId = body?.user_id;
    if (typeof memberId !== 'number' || !Number.isSafeInteger(memberId) || memberId <= 0) return fail('Invalid user ID', 400);
    if (memberId === user.id) return fail('Project owner does not need to be added as a member', 409);
    const account = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(memberId).first<{ id: number }>();
    if (!account) return fail('User not found', 404);
    try {
      const results = await env.DB.batch([
        env.DB.prepare('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)').bind(projectId, memberId),
        activityAfterSuccessfulWrite(env.DB, projectId, null, user.id, 'member_added', { member_user_id: memberId }),
      ]);
      const member = await env.DB.prepare(`SELECT pm.id, pm.project_id, pm.user_id, u.name, u.email, pm.role, pm.joined_at
        FROM project_members pm INNER JOIN users u ON u.id = pm.user_id WHERE pm.id = ?`)
        .bind(results[0]?.meta.last_row_id).first<Record<string, unknown>>();
      return member ? json(true, 'Project member added successfully', { member }, 201) : fail('Internal server error', 500);
    } catch (error) {
      if (isUniqueConstraint(error, 'project_members.project_id, project_members.user_id')) return fail('User is already a project member', 409);
      throw error;
    }
  }
  if (item && request.method === 'DELETE') {
    const memberId = parseId(item[2]);
    if (memberId === null) return fail('Invalid member user ID', 400);
    if (memberId === user.id) return fail('Project owner cannot be removed', 409);
    const member = await env.DB.prepare('SELECT id FROM project_members WHERE project_id = ? AND user_id = ?')
      .bind(projectId, memberId).first<{ id: number }>();
    if (!member) return fail('Project member not found', 404);
    await env.DB.batch([
      env.DB.prepare('UPDATE tasks SET assigned_to = NULL, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND assigned_to = ?').bind(projectId, memberId),
      env.DB.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?').bind(projectId, memberId),
      activityAfterSuccessfulWrite(env.DB, projectId, null, user.id, 'member_removed', { member_user_id: memberId }),
    ]);
    return json(true, 'Project member removed successfully');
  }
  return fail('Method not allowed', 405);
}

async function comments(request: Request, env: Env, user: AuthClaims): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const match = /^\/api\/projects\/([^/]+)\/tasks\/([^/]+)\/comments(?:\/([^/]+))?$/u.exec(path);
  if (!match) return null;
  const projectId = parseId(match[1]);
  const taskId = parseId(match[2]);
  const commentId = match[3] === undefined ? null : parseId(match[3]);
  if (projectId === null || taskId === null) return fail('Invalid project ID or task ID', 400);
  if (match[3] !== undefined && commentId === null) return fail('Invalid project ID, task ID, or comment ID', 400);
  const task = await env.DB.prepare(`SELECT t.id FROM tasks t INNER JOIN projects p ON p.id = t.project_id
    WHERE t.id = ? AND t.project_id = ? AND p.owner_id = ?`).bind(taskId, projectId, user.id).first<{ id: number }>();
  if (!task) return fail('Task not found', 404);

  if (!match[3] && request.method === 'GET') {
    const result = await env.DB.prepare(`SELECT c.id, c.task_id, c.user_id, u.name AS author_name, c.content, c.created_at, c.updated_at
      FROM task_comments c INNER JOIN users u ON u.id = c.user_id WHERE c.task_id = ? ORDER BY c.created_at ASC, c.id ASC`)
      .bind(taskId).all<Record<string, unknown>>();
    return json(true, undefined, { comments: result.results });
  }
  if (!match[3] && request.method === 'POST') {
    const body = await readJson(request);
    if (typeof body?.content !== 'string') return fail('Comment content must be a string', 400);
    const content = body.content.trim();
    if (!content) return fail('Comment content cannot be empty', 400);
    if (content.length > 5000) return fail('Comment cannot exceed 5000 characters', 400);
    const results = await env.DB.batch([
      env.DB.prepare('INSERT INTO task_comments (task_id, user_id, content) VALUES (?, ?, ?)').bind(taskId, user.id, content),
      env.DB.prepare(`INSERT INTO activity_logs (project_id, task_id, user_id, action_type, details)
        SELECT ?, ?, ?, 'comment_added', json_object('comment_id', last_insert_rowid()) WHERE changes() > 0`)
        .bind(projectId, taskId, user.id),
    ]);
    const newId = Number(results[0]?.meta.last_row_id);
    const comment = await selectComment(env.DB, taskId, newId);
    return comment ? json(true, 'Comment added successfully', { comment }, 201) : fail('Internal server error', 500);
  }

  if (commentId === null) return fail('Method not allowed', 405);
  const comment = await env.DB.prepare('SELECT id, user_id FROM task_comments WHERE id = ? AND task_id = ?')
    .bind(commentId, taskId).first<{ id: number; user_id: number }>();
  if (!comment) return fail('Comment not found', 404);
  if (comment.user_id !== user.id) return fail('You are not authorized to modify this comment', 403);
  if (request.method === 'PUT') {
    const body = await readJson(request);
    if (typeof body?.content !== 'string') return fail('Comment content must be a string', 400);
    const content = body.content.trim();
    if (!content) return fail('Comment content cannot be empty', 400);
    if (content.length > 5000) return fail('Comment cannot exceed 5000 characters', 400);
    await env.DB.batch([
      env.DB.prepare('UPDATE task_comments SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND task_id = ? AND user_id = ?')
        .bind(content, commentId, taskId, user.id),
      activityAfterSuccessfulWrite(env.DB, projectId, taskId, user.id, 'comment_updated', { comment_id: commentId }),
    ]);
    const updated = await selectComment(env.DB, taskId, commentId);
    return updated ? json(true, 'Comment updated successfully', { comment: updated }) : fail('Comment not found', 404);
  }
  if (request.method === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM task_comments WHERE id = ? AND task_id = ? AND user_id = ?').bind(commentId, taskId, user.id),
      activityAfterSuccessfulWrite(env.DB, projectId, taskId, user.id, 'comment_deleted', { comment_id: commentId }),
    ]);
    return json(true, 'Comment deleted successfully');
  }
  return fail('Method not allowed', 405);
}

async function selectComment(db: D1Database, taskId: number, commentId: number): Promise<Record<string, unknown> | null> {
  return db.prepare(`SELECT c.id, c.task_id, c.user_id, u.name AS author_name, c.content, c.created_at, c.updated_at
    FROM task_comments c INNER JOIN users u ON u.id = c.user_id WHERE c.id = ? AND c.task_id = ?`)
    .bind(commentId, taskId).first<Record<string, unknown>>();
}

async function activityHistory(request: Request, env: Env, user: AuthClaims): Promise<Response | null> {
  const match = /^\/api\/projects\/([^/]+)\/activity$/u.exec(new URL(request.url).pathname);
  if (!match) return null;
  if (request.method !== 'GET') return fail('Method not allowed', 405);
  const projectId = parseId(match[1]);
  if (projectId === null) return fail('Invalid project ID', 400);
  if (!await ownsProject(env.DB, projectId, user.id)) return fail('Project not found', 404);
  const result = await env.DB.prepare(`SELECT al.id, al.project_id, al.task_id, al.user_id, al.action_type, al.details,
      u.name AS actor_name, al.created_at FROM activity_logs al LEFT JOIN users u ON u.id = al.user_id
      WHERE al.project_id = ? ORDER BY al.created_at DESC, al.id DESC`).bind(projectId).all<Record<string, unknown>>();
  const activityItems = result.results.map((item) => ({
    ...item,
    details: typeof item.details === 'string' ? parseDetails(item.details) : item.details,
  }));
  return json(true, 'Project activity retrieved successfully', activityItems);
}

function parseDetails(value: string): unknown {
  try { return JSON.parse(value) as unknown; } catch { return null; }
}

export async function handleResources(request: Request, env: Env, user: AuthClaims): Promise<Response> {
  try {
    const path = new URL(request.url).pathname;
    if (path === '/api/dashboard/stats') {
      if (request.method !== 'GET') return fail('Method not allowed', 405);
      return await dashboard(env, user);
    }
    const handlers = [projects, members, comments, activityHistory, tasks];
    for (const handler of handlers) {
      const response = await handler(request, env, user);
      if (response) return response;
    }
    return fail('Not found', 404);
  } catch {
    return fail('Internal server error', 500);
  }
}
