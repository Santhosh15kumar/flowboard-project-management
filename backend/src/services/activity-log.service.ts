import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import pool from "../config/database.js";
import type {
  CreateActivityLogInput,
  ActivityLog,
} from "../types/activity-log.types.js";

interface ActivityLogRow extends RowDataPacket, ActivityLog {}

export class ActivityLogServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "ActivityLogServiceError";
  }
}

export async function insertActivityLog(
  connection: PoolConnection,
  input: CreateActivityLogInput,
): Promise<void> {
  await connection.execute<ResultSetHeader>(
    `INSERT INTO activity_logs
      (project_id, task_id, user_id, action_type, details)
     VALUES (?, ?, ?, ?, ?)`,
    [
      input.project_id,
      input.task_id ?? null,
      input.user_id ?? null,
      input.action_type,
      input.details ? JSON.stringify(input.details) : null,
    ],
  );
}

export async function getProjectActivity(
  projectId: number,
  userId: number,
): Promise<ActivityLog[]> {
  const [projects] = await pool.execute<RowDataPacket[]>(
    `SELECT id
     FROM projects
     WHERE id = ? AND owner_id = ?`,
    [projectId, userId],
  );

  if (!projects[0]) {
    throw new ActivityLogServiceError("Project not found", 404);
  }

  const [rows] = await pool.execute<ActivityLogRow[]>(
    `SELECT
       al.id,
       al.project_id,
       al.task_id,
       al.user_id,
       al.action_type,
       al.details,
       u.name AS actor_name,
       al.created_at
     FROM activity_logs al
     LEFT JOIN users u ON u.id = al.user_id
     WHERE al.project_id = ?
     ORDER BY al.created_at DESC, al.id DESC`,
    [projectId],
  );

  return rows;
}
