import type { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "../config/database.js";
import type {
  AddProjectMemberInput,
  ProjectMember,
} from "../types/project-member.types.js";
import { insertActivityLog } from "./activity-log.service.js";

export class ProjectMemberServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "ProjectMemberServiceError";
  }
}

interface ProjectOwnerRow extends RowDataPacket {
  id: number;
}

interface UserRow extends RowDataPacket {
  id: number;
}

interface ProjectMemberRow extends RowDataPacket, ProjectMember {}

async function verifyProjectOwnership(
  projectId: number,
  userId: number,
): Promise<void> {
  const [rows] = await pool.execute<ProjectOwnerRow[]>(
    `SELECT id
     FROM projects
     WHERE id = ? AND owner_id = ?`,
    [projectId, userId],
  );

  if (rows.length === 0) {
    throw new ProjectMemberServiceError("Project not found", 404);
  }
}

export async function getProjectMembers(
  projectId: number,
  userId: number,
): Promise<ProjectMember[]> {
  await verifyProjectOwnership(projectId, userId);

  const [rows] = await pool.execute<ProjectMemberRow[]>(
    `SELECT
       pm.id,
       pm.project_id,
       pm.user_id,
       u.name,
       u.email,
       pm.role,
       pm.joined_at
     FROM project_members pm
     INNER JOIN users u ON u.id = pm.user_id
     WHERE pm.project_id = ?
     ORDER BY pm.joined_at ASC, pm.id ASC`,
    [projectId],
  );

  return rows;
}

export async function addProjectMember(
  projectId: number,
  input: AddProjectMemberInput,
  userId: number,
): Promise<ProjectMember> {
  await verifyProjectOwnership(projectId, userId);

  if (!Number.isSafeInteger(input.user_id) || input.user_id <= 0) {
    throw new ProjectMemberServiceError("Invalid user ID", 400);
  }

  if (input.user_id === userId) {
    throw new ProjectMemberServiceError(
      "Project owner does not need to be added as a member",
      409,
    );
  }

  const [users] = await pool.execute<UserRow[]>(
    "SELECT id FROM users WHERE id = ?",
    [input.user_id],
  );

  if (users.length === 0) {
    throw new ProjectMemberServiceError("User not found", 404);
  }

  const [existing] = await pool.execute<UserRow[]>(
    `SELECT user_id AS id
     FROM project_members
     WHERE project_id = ? AND user_id = ?`,
    [projectId, input.user_id],
  );

  if (existing.length > 0) {
    throw new ProjectMemberServiceError(
      "User is already a project member",
      409,
    );
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO project_members (project_id, user_id)
       VALUES (?, ?)`,
      [projectId, input.user_id],
    );

    await insertActivityLog(connection, {
      project_id: projectId,
      user_id: userId,
      action_type: "member_added",
      details: {
        member_user_id: input.user_id,
      },
    });

    const [members] = await connection.execute<ProjectMemberRow[]>(
      `SELECT
         pm.id,
         pm.project_id,
         pm.user_id,
         u.name,
         u.email,
         pm.role,
         pm.joined_at
       FROM project_members pm
       INNER JOIN users u ON u.id = pm.user_id
       WHERE pm.id = ?`,
      [result.insertId],
    );

    const addedMember = members[0];

    if (!addedMember) {
      throw new ProjectMemberServiceError(
        "Could not retrieve the added project member",
        500,
      );
    }

    await connection.commit();

    return addedMember;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function removeProjectMember(
  projectId: number,
  memberUserId: number,
  userId: number,
): Promise<void> {
  await verifyProjectOwnership(projectId, userId);

  if (!Number.isSafeInteger(memberUserId) || memberUserId <= 0) {
    throw new ProjectMemberServiceError("Invalid user ID", 400);
  }

  if (memberUserId === userId) {
    throw new ProjectMemberServiceError("Project owner cannot be removed", 409);
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await connection.execute(
      `UPDATE tasks
       SET assigned_to = NULL
       WHERE project_id = ? AND assigned_to = ?`,
      [projectId, memberUserId],
    );

    const [result] = await connection.execute<ResultSetHeader>(
      `DELETE FROM project_members
       WHERE project_id = ? AND user_id = ?`,
      [projectId, memberUserId],
    );

    if (result.affectedRows === 0) {
      throw new ProjectMemberServiceError("Project member not found", 404);
    }

    await insertActivityLog(connection, {
      project_id: projectId,
      user_id: userId,
      action_type: "member_removed",
      details: {
        member_user_id: memberUserId,
      },
    });

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
