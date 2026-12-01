import type { Request, Response } from "express";
import {
  addProjectMember,
  getProjectMembers,
  removeProjectMember,
  ProjectMemberServiceError,
} from "../services/project-member.service.js";

function getProjectId(req: Request): number | null {
  const projectId = Number(req.params.id);

  return Number.isSafeInteger(projectId) && projectId > 0 ? projectId : null;
}

export async function getMembers(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getProjectId(req);

    if (projectId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
      return;
    }

    const members = await getProjectMembers(projectId, req.user.id);

    res.status(200).json({
      success: true,
      data: { members },
    });
  } catch (error) {
    if (error instanceof ProjectMemberServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Get project members error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function addMember(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getProjectId(req);

    if (projectId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
      return;
    }

    const member = await addProjectMember(
      projectId,
      { user_id: req.body?.user_id },
      req.user.id,
    );

    res.status(201).json({
      success: true,
      message: "Project member added successfully",
      data: { member },
    });
  } catch (error) {
    if (error instanceof ProjectMemberServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Add project member error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function removeMember(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getProjectId(req);
    const memberUserId = Number(req.params.userId);

    if (projectId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
      return;
    }

    if (!Number.isSafeInteger(memberUserId) || memberUserId <= 0) {
      res.status(400).json({
        success: false,
        message: "Invalid member user ID",
      });
      return;
    }

    await removeProjectMember(projectId, memberUserId, req.user.id);

    res.status(200).json({
      success: true,
      message: "Project member removed successfully",
    });
  } catch (error) {
    if (error instanceof ProjectMemberServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Remove project member error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}
