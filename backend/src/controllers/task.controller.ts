import type { Request, Response } from "express";

import {
  createTask,
  getProjectTasks,
  getTaskById,
  updateTask,
  deleteTask,
  TaskServiceError,
} from "../services/task.service.js";

function getAuthenticatedUserId(req: Request): number {
  if (!req.user) {
    throw new TaskServiceError("Authentication required", 401);
  }

  return req.user.id;
}

function parsePositiveId(value: string | string[] | undefined): number {
  if (typeof value !== "string") {
    throw new TaskServiceError("Invalid ID", 400);
  }

  const id = Number(value);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TaskServiceError("Invalid ID", 400);
  }

  return id;
}

function handleError(error: unknown, res: Response): void {
  if (error instanceof TaskServiceError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  console.error("Task controller error:", error);

  res.status(500).json({
    success: false,
    message: "Internal server error",
  });
}

export async function create(req: Request, res: Response): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const projectId = parsePositiveId(req.params.projectId!);

    const task = await createTask(projectId, req.body, userId);

    res.status(201).json({
      success: true,
      message: "Task created successfully",
      data: task,
    });
  } catch (error) {
    handleError(error, res);
  }
}

export async function getAll(req: Request, res: Response): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const projectId = parsePositiveId(req.params.projectId!);

    const tasks = await getProjectTasks(projectId, userId);

    res.status(200).json({
      success: true,
      data: tasks,
    });
  } catch (error) {
    handleError(error, res);
  }
}

export async function getOne(req: Request, res: Response): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const taskId = parsePositiveId(req.params.id!);

    const task = await getTaskById(taskId, userId);

    res.status(200).json({
      success: true,
      data: task,
    });
  } catch (error) {
    handleError(error, res);
  }
}

export async function update(req: Request, res: Response): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const taskId = parsePositiveId(req.params.id!);

    const task = await updateTask(taskId, req.body, userId);

    res.status(200).json({
      success: true,
      message: "Task updated successfully",
      data: task,
    });
  } catch (error) {
    handleError(error, res);
  }
}

export async function remove(req: Request, res: Response): Promise<void> {
  try {
    const userId = getAuthenticatedUserId(req);
    const taskId = parsePositiveId(req.params.id!);

    await deleteTask(taskId, userId);

    res.status(200).json({
      success: true,
      message: "Task deleted successfully",
    });
  } catch (error) {
    handleError(error, res);
  }
}
