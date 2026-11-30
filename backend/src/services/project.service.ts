import type { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "../config/database.js";
import type {
  CreateProjectInput,
  UpdateProjectInput,
  Project,
} from "../types/project.types.js";

interface ProjectRow extends RowDataPacket, Project {}

export class ProjectServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "ProjectServiceError";
  }
}

export async function createProject(
  input: CreateProjectInput,
  userId: number,
): Promise<Project> {
  const name = input.name?.trim();
  const description = input.description?.trim() || null;

  if (!name) {
    throw new ProjectServiceError("Project name is required", 400);
  }

  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO projects (name, description, owner_id)
     VALUES (?, ?, ?)`,
    [name, description, userId],
  );

  const [rows] = await pool.execute<ProjectRow[]>(
    "SELECT * FROM projects WHERE id = ? AND owner_id = ?",
    [result.insertId, userId],
  );

  if (!rows[0]) {
    throw new ProjectServiceError("Project could not be retrieved", 500);
  }

  return rows[0];
}

export async function getUserProjects(userId: number): Promise<Project[]> {
  const [rows] = await pool.execute<ProjectRow[]>(
    `SELECT * FROM projects
     WHERE owner_id = ?
     ORDER BY created_at DESC`,
    [userId],
  );

  return rows;
}

export async function getProjectById(
  projectId: number,
  userId: number,
): Promise<Project> {
  const [rows] = await pool.execute<ProjectRow[]>(
    `SELECT * FROM projects
     WHERE id = ? AND owner_id = ?
     LIMIT 1`,
    [projectId, userId],
  );

  if (!rows[0]) {
    throw new ProjectServiceError("Project not found", 404);
  }

  return rows[0];
}

export async function updateProject(
  projectId: number,
  input: UpdateProjectInput,
  userId: number,
): Promise<Project> {
  const name = input.name?.trim();
  const description = input.description?.trim();

  if (input.name !== undefined && !name) {
    throw new ProjectServiceError("Project name cannot be empty", 400);
  }

  if (name === undefined && description === undefined) {
    throw new ProjectServiceError("At least one field is required", 400);
  }

  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE projects
     SET name = COALESCE(?, name),
         description = COALESCE(?, description)
     WHERE id = ? AND owner_id = ?`,
    [name ?? null, description ?? null, projectId, userId],
  );

  if (result.affectedRows === 0) {
    throw new ProjectServiceError("Project not found", 404);
  }

  return getProjectById(projectId, userId);
}

export async function deleteProject(
  projectId: number,
  userId: number,
): Promise<void> {
  const [result] = await pool.execute<ResultSetHeader>(
    `DELETE FROM projects
     WHERE id = ? AND owner_id = ?`,
    [projectId, userId],
  );

  if (result.affectedRows === 0) {
    throw new ProjectServiceError("Project not found", 404);
  }
}
