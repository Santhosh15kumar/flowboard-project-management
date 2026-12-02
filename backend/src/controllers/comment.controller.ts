import type { Request, Response } from "express";
import {
  createTaskComment,
  deleteTaskComment,
  getTaskComments,
  updateTaskComment,
  CommentServiceError,
} from "../services/comment.service.js";

function getPositiveId(value: string | string[] | undefined): number | null {
  if (typeof value !== "string") {
    return null;
  }

  const id = Number(value);

  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function getComments(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getPositiveId(req.params.id);
    const taskId = getPositiveId(req.params.taskId);

    if (projectId === null || taskId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID or task ID",
      });
      return;
    }

    const comments = await getTaskComments(projectId, taskId, req.user.id);

    res.status(200).json({
      success: true,
      data: { comments },
    });
  } catch (error) {
    if (error instanceof CommentServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Get task comments error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function addComment(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getPositiveId(req.params.id);
    const taskId = getPositiveId(req.params.taskId);

    if (projectId === null || taskId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID or task ID",
      });
      return;
    }

    const comment = await createTaskComment(projectId, taskId, req.user.id, {
      content: req.body?.content,
    });

    res.status(201).json({
      success: true,
      message: "Comment added successfully",
      data: { comment },
    });
  } catch (error) {
    if (error instanceof CommentServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Add task comment error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function editComment(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getPositiveId(req.params.id);
    const taskId = getPositiveId(req.params.taskId);
    const commentId = getPositiveId(req.params.commentId);

    if (projectId === null || taskId === null || commentId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID, task ID, or comment ID",
      });
      return;
    }

    const comment = await updateTaskComment(
      projectId,
      taskId,
      commentId,
      req.user.id,
      {
        content: req.body?.content,
      },
    );

    res.status(200).json({
      success: true,
      message: "Comment updated successfully",
      data: { comment },
    });
  } catch (error) {
    if (error instanceof CommentServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Update task comment error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export async function removeComment(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getPositiveId(req.params.id);
    const taskId = getPositiveId(req.params.taskId);
    const commentId = getPositiveId(req.params.commentId);

    if (projectId === null || taskId === null || commentId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID, task ID, or comment ID",
      });
      return;
    }

    await deleteTaskComment(projectId, taskId, commentId, req.user.id);

    res.status(200).json({
      success: true,
      message: "Comment deleted successfully",
    });
  } catch (error) {
    if (error instanceof CommentServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Delete task comment error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}
