import type { RowDataPacket } from "mysql2";
import pool from "../config/database.js";

export interface DashboardStats {
  totalProjects: number;
  totalTasks: number;
  todoTasks: number;
  inProgressTasks: number;
  completedTasks: number;
  overdueTasks: number;
}

interface DashboardStatsRow extends RowDataPacket {
  totalProjects: number;
  totalTasks: number;
  todoTasks: number;
  inProgressTasks: number;
  completedTasks: number;
  overdueTasks: number;
}

export async function getDashboardStats(
  userId: number,
): Promise<DashboardStats> {
  const [rows] = await pool.execute<DashboardStatsRow[]>(
    `SELECT
      (SELECT COUNT(*)
       FROM projects
       WHERE owner_id = ?) AS totalProjects,

      (SELECT COUNT(*)
       FROM tasks t
       INNER JOIN projects p ON p.id = t.project_id
       WHERE p.owner_id = ?) AS totalTasks,

      (SELECT COUNT(*)
       FROM tasks t
       INNER JOIN projects p ON p.id = t.project_id
       WHERE p.owner_id = ? AND t.status = 'todo') AS todoTasks,

      (SELECT COUNT(*)
       FROM tasks t
       INNER JOIN projects p ON p.id = t.project_id
       WHERE p.owner_id = ? AND t.status = 'in_progress') AS inProgressTasks,

      (SELECT COUNT(*)
       FROM tasks t
       INNER JOIN projects p ON p.id = t.project_id
       WHERE p.owner_id = ? AND t.status = 'done') AS completedTasks,

      (SELECT COUNT(*)
       FROM tasks t
       INNER JOIN projects p ON p.id = t.project_id
       WHERE p.owner_id = ?
         AND t.status != 'done'
         AND t.due_date < CURRENT_DATE()) AS overdueTasks`,
    [userId, userId, userId, userId, userId, userId],
  );

  const stats = rows[0];
  if (!stats) {
    throw new Error("Failed to retrieve dashboard statistics");
  }

  return {
    totalProjects: Number(stats.totalProjects),
    totalTasks: Number(stats.totalTasks),
    todoTasks: Number(stats.todoTasks),
    inProgressTasks: Number(stats.inProgressTasks),
    completedTasks: Number(stats.completedTasks),
    overdueTasks: Number(stats.overdueTasks),
  };
}
