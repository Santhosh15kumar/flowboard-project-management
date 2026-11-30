import type { Request, Response } from "express";
import {
  createProject,
  getUserProjects,
  ProjectServiceError,
  getProjectById,
  updateProject,
  deleteProject,
} from "../services/project.service.js";

export async function create(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const project = await createProject(req.body, req.user.id);

    res.status(201).json({
      success: true,
      message: "Project created successfully",
      data: { project },
    });
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Create project error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function getAll(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projects = await getUserProjects(req.user.id);

    res.status(200).json({
      success: true,
      message: "Projects retrieved successfully",
      data: { projects },
    });
  } catch (error) {
    console.error("Get projects error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function getOne(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = Number(req.params.id);

    if (!Number.isSafeInteger(projectId) || projectId <= 0) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
      return;
    }

    const project = await getProjectById(projectId, req.user.id);

    res.status(200).json({
      success: true,
      message: "Project retrieved successfully",
      data: { project },
    });
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Get project error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function update(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = Number(req.params.id);

    if (!Number.isSafeInteger(projectId) || projectId <= 0) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
      return;
    }

    const project = await updateProject(projectId, req.body, req.user.id);

    res.status(200).json({
      success: true,
      message: "Project updated successfully",
      data: { project },
    });
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Update project error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function remove(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = Number(req.params.id);

    if (!Number.isSafeInteger(projectId) || projectId <= 0) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
      return;
    }

    await deleteProject(projectId, req.user.id);

    res.status(200).json({
      success: true,
      message: "Project deleted successfully",
    });
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Delete project error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}
