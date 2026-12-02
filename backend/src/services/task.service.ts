import type { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "../config/database.js";
import type {
  CreateTaskInput,
  UpdateTaskInput,
  Task,
  TaskFilters,
  PaginationOptions,
  PaginatedTasks,
} from "../types/task.types.js";
import { insertActivityLog } from "./activity-log.service.js";

interface TaskRow extends RowDataPacket, Task {}

export class TaskServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "TaskServiceError";
  }
}

async function verifyProjectOwnership(
  projectId: number,
  userId: number,
): Promise<void> {
  const [projects] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM projects WHERE id = ? AND owner_id = ?",
    [projectId, userId],
  );

  if (projects.length === 0) {
    throw new TaskServiceError("Project not found", 404);
  }
}

function validateTaskStatus(status: unknown): void {
  const validStatuses = ["todo", "in_progress", "done"];

  if (status !== undefined && !validStatuses.includes(status as string)) {
    throw new TaskServiceError("Invalid task status", 400);
  }
}

function validateTaskPriority(priority: unknown): void {
  const validPriorities = ["low", "medium", "high"];

  if (priority !== undefined && !validPriorities.includes(priority as string)) {
    throw new TaskServiceError("Invalid task priority", 400);
  }
}

function validateDueDate(date: unknown): void {
  if (date === undefined || date === null || date === "") {
    return;
  }

  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new TaskServiceError("Invalid due date. Use YYYY-MM-DD format", 400);
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`);

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    throw new TaskServiceError("Invalid calendar date", 400);
  }
}

async function verifyAssignedUser(
  projectId: number,
  assignedTo: number | null | undefined,
): Promise<void> {
  if (assignedTo === undefined || assignedTo === null) {
    return;
  }

  if (!Number.isSafeInteger(assignedTo) || assignedTo <= 0) {
    throw new TaskServiceError("Invalid assigned user ID", 400);
  }

  const [users] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM users WHERE id = ?",
    [assignedTo],
  );

  if (users.length === 0) {
    throw new TaskServiceError("Assigned user not found", 400);
  }

  const [members] = await pool.execute<RowDataPacket[]>(
    `SELECT p.id
     FROM projects p
     LEFT JOIN project_members pm
       ON pm.project_id = p.id
       AND pm.user_id = ?
     WHERE p.id = ?
       AND (p.owner_id = ? OR pm.user_id IS NOT NULL)
     LIMIT 1`,
    [assignedTo, projectId, assignedTo],
  );

  if (members.length === 0) {
    throw new TaskServiceError(
      "Assigned user must be a member of this project",
      400,
    );
  }
}

export async function createTask(
  projectId: number,
  input: CreateTaskInput,
  userId: number,
): Promise<Task> {
  await verifyProjectOwnership(projectId, userId);

  const title = input.title?.trim();

  if (!title) {
    throw new TaskServiceError("Task title is required", 400);
  }

  if (title.length > 200) {
    throw new TaskServiceError("Task title cannot exceed 200 characters", 400);
  }

  validateTaskPriority(input.priority);
  validateDueDate(input.due_date);
  await verifyAssignedUser(projectId, input.assigned_to);

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO tasks
        (project_id, title, description, priority, assigned_to, due_date, position)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        projectId,
        title,
        input.description?.trim() || null,
        input.priority ?? "medium",
        input.assigned_to ?? null,
        input.due_date ?? null,
        input.position ?? 0,
      ],
    );

    await insertActivityLog(connection, {
      project_id: projectId,
      task_id: result.insertId,
      user_id: userId,
      action_type: "task_created",
      details: {
        title,
        priority: input.priority ?? "medium",
      },
    });

    const [tasks] = await connection.execute<TaskRow[]>(
      "SELECT * FROM tasks WHERE id = ? AND project_id = ?",
      [result.insertId, projectId],
    );

    await connection.commit();

    return tasks[0]!;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getProjectTasks(
  projectId: number,
  userId: number,
  filters: TaskFilters = {},
  pagination: PaginationOptions = {
    page: 1,
    limit: 10,
  },
): Promise<PaginatedTasks> {
  await verifyProjectOwnership(projectId, userId);

  let query = "SELECT * FROM tasks WHERE project_id = ?";
  const values: (string | number)[] = [projectId];

  // Search tasks by title
  if (filters.search) {
    query += " AND title LIKE ?";
    values.push(`%${filters.search}%`);
  }

  // Filter by status
  if (filters.status) {
    query += " AND status = ?";
    values.push(filters.status);
  }

  // Filter by priority
  if (filters.priority) {
    query += " AND priority = ?";
    values.push(filters.priority);
  }

  // Filter by assigned user
  if (filters.assigned_to !== undefined) {
    query += " AND assigned_to = ?";
    values.push(filters.assigned_to);
  }

  // Safe sorting
  const allowedSortColumns = ["created_at", "due_date", "priority", "title"];

  const sortBy = allowedSortColumns.includes(filters.sortBy ?? "")
    ? filters.sortBy!
    : "position";

  const sortOrder = filters.sortOrder === "DESC" ? "DESC" : "ASC";

  // Count matching tasks
  const countQuery = query.replace("SELECT *", "SELECT COUNT(*) AS totalItems");

  const [countRows] = await pool.execute<RowDataPacket[]>(countQuery, values);

  const totalItems = Number(countRows[0]?.totalItems ?? 0);

  // Calculate pagination
  const offset = (pagination.page - 1) * pagination.limit;
  const totalPages = Math.ceil(totalItems / pagination.limit);

  // Fetch only the requested page
  query += ` ORDER BY ${sortBy} ${sortOrder} LIMIT ? OFFSET ?`;

  const [tasks] = await pool.execute<TaskRow[]>(query, [
    ...values,
    pagination.limit,
    offset,
  ]);

  return {
    tasks,
    pagination: {
      currentPage: pagination.page,
      pageSize: pagination.limit,
      totalItems,
      totalPages,
    },
  };
}

export async function getTaskById(
  taskId: number,
  userId: number,
): Promise<Task> {
  const [tasks] = await pool.execute<TaskRow[]>(
    `SELECT t.*
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     WHERE t.id = ? AND p.owner_id = ?`,
    [taskId, userId],
  );

  if (tasks.length === 0) {
    throw new TaskServiceError("Task not found", 404);
  }

  return tasks[0]!;
}

export async function updateTask(
  taskId: number,
  input: UpdateTaskInput,
  userId: number,
): Promise<Task> {
  const existingTask = await getTaskById(taskId, userId);

  validateTaskStatus(input.status);
  validateTaskPriority(input.priority);
  validateDueDate(input.due_date);
  await verifyAssignedUser(existingTask.project_id, input.assigned_to);

  const updates: string[] = [];
  const values: unknown[] = [];

  if (input.title !== undefined) {
    const title = input.title.trim();

    if (!title || title.length > 200) {
      throw new TaskServiceError(
        "Task title must contain 1-200 characters",
        400,
      );
    }

    updates.push("title = ?");
    values.push(title);
  }

  if (input.description !== undefined) {
    updates.push("description = ?");
    values.push(input.description?.trim() || null);
  }

  if (input.status !== undefined) {
    updates.push("status = ?");
    values.push(input.status);
  }

  if (input.priority !== undefined) {
    updates.push("priority = ?");
    values.push(input.priority);
  }

  if (input.assigned_to !== undefined) {
    updates.push("assigned_to = ?");
    values.push(input.assigned_to);
  }

  if (input.due_date !== undefined) {
    updates.push("due_date = ?");
    values.push(input.due_date);
  }

  if (input.position !== undefined) {
    updates.push("position = ?");
    values.push(input.position);
  }

  if (updates.length === 0) {
    throw new TaskServiceError("At least one field is required to update", 400);
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    values.push(taskId);

    await connection.execute(
      `UPDATE tasks SET ${updates.join(", ")} WHERE id = ?`,
      values as (string | number | null)[],
    );

    if (input.status !== undefined && input.status !== existingTask.status) {
      await insertActivityLog(connection, {
        project_id: existingTask.project_id,
        task_id: taskId,
        user_id: userId,
        action_type: "task_status_changed",
        details: {
          old_status: existingTask.status,
          new_status: input.status,
        },
      });
    }

    if (
      input.assigned_to !== undefined &&
      input.assigned_to !== existingTask.assigned_to
    ) {
      await insertActivityLog(connection, {
        project_id: existingTask.project_id,
        task_id: taskId,
        user_id: userId,
        action_type: "task_assigned",
        details: {
          old_assigned_to: existingTask.assigned_to,
          new_assigned_to: input.assigned_to,
        },
      });
    }

    await insertActivityLog(connection, {
      project_id: existingTask.project_id,
      task_id: taskId,
      user_id: userId,
      action_type: "task_updated",
      details: {
        updated_fields: Object.keys(input),
      },
    });

    const [tasks] = await connection.execute<TaskRow[]>(
      "SELECT * FROM tasks WHERE id = ?",
      [taskId],
    );

    await connection.commit();

    return tasks[0]!;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function deleteTask(
  taskId: number,
  userId: number,
): Promise<void> {
  const task = await getTaskById(taskId, userId);

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await insertActivityLog(connection, {
      project_id: task.project_id,
      task_id: task.id,
      user_id: userId,
      action_type: "task_deleted",
      details: {
        deleted_task_id: task.id,
        title: task.title,
      },
    });

    await connection.execute("DELETE FROM tasks WHERE id = ?", [task.id]);

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
