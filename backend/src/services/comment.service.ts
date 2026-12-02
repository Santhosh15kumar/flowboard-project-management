import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import pool from "../config/database.js";
import type {
  CreateCommentInput,
  UpdateCommentInput,
  TaskComment,
} from "../types/comment.types.js";
import { insertActivityLog } from "./activity-log.service.js";

interface TaskProjectRow extends RowDataPacket {
  project_id: number;
}

interface CommentOwnershipRow extends RowDataPacket {
  id: number;
  user_id: number;
}

interface TaskCommentRow extends RowDataPacket, TaskComment {}

export class CommentServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "CommentServiceError";
  }
}

function validateCommentContent(content: unknown): string {
  if (typeof content !== "string") {
    throw new CommentServiceError("Comment content must be a string", 400);
  }

  const trimmedContent = content.trim();

  if (!trimmedContent) {
    throw new CommentServiceError("Comment content cannot be empty", 400);
  }

  if (trimmedContent.length > 5000) {
    throw new CommentServiceError("Comment cannot exceed 5000 characters", 400);
  }

  return trimmedContent;
}

async function verifyTaskOwnership(
  connection: PoolConnection,
  projectId: number,
  taskId: number,
  userId: number,
): Promise<void> {
  const [rows] = await connection.execute<TaskProjectRow[]>(
    `SELECT t.project_id
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     WHERE t.id = ?
       AND t.project_id = ?
       AND p.owner_id = ?`,
    [taskId, projectId, userId],
  );

  if (!rows[0]) {
    throw new CommentServiceError("Task not found", 404);
  }
}

async function getCommentById(
  connection: PoolConnection,
  taskId: number,
  commentId: number,
): Promise<TaskComment> {
  const [rows] = await connection.execute<TaskCommentRow[]>(
    `SELECT
       c.id,
       c.task_id,
       c.user_id,
       u.name AS author_name,
       c.content,
       c.created_at,
       c.updated_at
     FROM task_comments c
     INNER JOIN users u ON u.id = c.user_id
     WHERE c.id = ? AND c.task_id = ?`,
    [commentId, taskId],
  );

  const comment = rows[0];

  if (!comment) {
    throw new CommentServiceError("Comment not found", 404);
  }

  return comment;
}

async function verifyCommentAuthor(
  connection: PoolConnection,
  taskId: number,
  commentId: number,
  userId: number,
): Promise<void> {
  const [rows] = await connection.execute<CommentOwnershipRow[]>(
    `SELECT c.id, c.user_id
     FROM task_comments c
     INNER JOIN tasks t ON t.id = c.task_id
     INNER JOIN projects p ON p.id = t.project_id
     WHERE c.id = ?
       AND c.task_id = ?
       AND p.owner_id = ?`,
    [commentId, taskId, userId],
  );

  const comment = rows[0];

  if (!comment) {
    throw new CommentServiceError("Comment not found", 404);
  }

  if (comment.user_id !== userId) {
    throw new CommentServiceError(
      "You are not authorized to modify this comment",
      403,
    );
  }
}

export async function getTaskComments(
  projectId: number,
  taskId: number,
  userId: number,
): Promise<TaskComment[]> {
  const connection = await pool.getConnection();

  try {
    await verifyTaskOwnership(connection, projectId, taskId, userId);

    const [rows] = await connection.execute<TaskCommentRow[]>(
      `SELECT
         c.id,
         c.task_id,
         c.user_id,
         u.name AS author_name,
         c.content,
         c.created_at,
         c.updated_at
       FROM task_comments c
       INNER JOIN users u ON u.id = c.user_id
       WHERE c.task_id = ?
       ORDER BY c.created_at ASC, c.id ASC`,
      [taskId],
    );

    return rows;
  } finally {
    connection.release();
  }
}

export async function createTaskComment(
  projectId: number,
  taskId: number,
  userId: number,
  input: CreateCommentInput,
): Promise<TaskComment> {
  const content = validateCommentContent(input.content);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await verifyTaskOwnership(connection, projectId, taskId, userId);

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO task_comments (task_id, user_id, content)
       VALUES (?, ?, ?)`,
      [taskId, userId, content],
    );

    await insertActivityLog(connection, {
      project_id: projectId,
      task_id: taskId,
      user_id: userId,
      action_type: "comment_added",
      details: {
        comment_id: result.insertId,
      },
    });

    const comment = await getCommentById(connection, taskId, result.insertId);

    await connection.commit();

    return comment;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateTaskComment(
  projectId: number,
  taskId: number,
  commentId: number,
  userId: number,
  input: UpdateCommentInput,
): Promise<TaskComment> {
  const content = validateCommentContent(input.content);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await verifyTaskOwnership(connection, projectId, taskId, userId);

    await verifyCommentAuthor(connection, taskId, commentId, userId);

    await connection.execute<ResultSetHeader>(
      `UPDATE task_comments
       SET content = ?
       WHERE id = ? AND task_id = ?`,
      [content, commentId, taskId],
    );

    await insertActivityLog(connection, {
      project_id: projectId,
      task_id: taskId,
      user_id: userId,
      action_type: "comment_updated",
      details: {
        comment_id: commentId,
      },
    });

    const comment = await getCommentById(connection, taskId, commentId);

    await connection.commit();

    return comment;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function deleteTaskComment(
  projectId: number,
  taskId: number,
  commentId: number,
  userId: number,
): Promise<void> {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await verifyTaskOwnership(connection, projectId, taskId, userId);

    await verifyCommentAuthor(connection, taskId, commentId, userId);

    await insertActivityLog(connection, {
      project_id: projectId,
      task_id: taskId,
      user_id: userId,
      action_type: "comment_deleted",
      details: {
        comment_id: commentId,
      },
    });

    await connection.execute<ResultSetHeader>(
      `DELETE FROM task_comments
       WHERE id = ? AND task_id = ?`,
      [commentId, taskId],
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
