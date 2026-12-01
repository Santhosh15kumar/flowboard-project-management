import type { Request, Response } from "express";

import {
  createTask,
  getProjectTasks,
  getTaskById,
  updateTask,
  deleteTask,
  TaskServiceError,
} from "../services/task.service.js";
import type { TaskFilters } from "../types/task.types.js";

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

    const filters: TaskFilters = {};

    // Search validation
    if (typeof req.query.search === "string") {
      filters.search = req.query.search.trim();
    } else if (req.query.search !== undefined) {
      throw new TaskServiceError("Invalid search parameter", 400);
    }

    // Status validation
    if (req.query.status !== undefined) {
      const status = req.query.status;

      if (
        typeof status !== "string" ||
        !["todo", "in_progress", "done"].includes(status)
      ) {
        throw new TaskServiceError("Invalid task status", 400);
      }

      filters.status = status as TaskFilters["status"];
    }

    // Priority validation
    if (req.query.priority !== undefined) {
      const priority = req.query.priority;

      if (
        typeof priority !== "string" ||
        !["low", "medium", "high"].includes(priority)
      ) {
        throw new TaskServiceError("Invalid task priority", 400);
      }

      filters.priority = priority as TaskFilters["priority"];
    }

    // Assigned user validation
    if (req.query.assigned_to !== undefined) {
      const assignedTo = Number(req.query.assigned_to);

      if (!Number.isSafeInteger(assignedTo) || assignedTo <= 0) {
        throw new TaskServiceError("Invalid assigned user ID", 400);
      }

      filters.assigned_to = assignedTo;
    }

    // Sorting validation
    if (req.query.sortBy !== undefined) {
      const sortBy = req.query.sortBy;

      if (
        typeof sortBy !== "string" ||
        !["created_at", "due_date", "priority", "title"].includes(sortBy)
      ) {
        throw new TaskServiceError("Invalid sort field", 400);
      }

      filters.sortBy = sortBy as TaskFilters["sortBy"];
    }

    if (req.query.sortOrder !== undefined) {
      const sortOrder = req.query.sortOrder;

      if (
        typeof sortOrder !== "string" ||
        !["ASC", "DESC"].includes(sortOrder)
      ) {
        throw new TaskServiceError("Invalid sort order", 400);
      }

      filters.sortOrder = sortOrder as TaskFilters["sortOrder"];
    }

    // Pagination validation
    const page = req.query.page === undefined ? 1 : Number(req.query.page);

    const limit = req.query.limit === undefined ? 10 : Number(req.query.limit);

    if (!Number.isSafeInteger(page) || page <= 0) {
      throw new TaskServiceError("Invalid page number", 400);
    }

    if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 100) {
      throw new TaskServiceError(
        "Invalid page size. Limit must be between 1 and 100",
        400,
      );
    }

    // Fetch paginated tasks
    const result = await getProjectTasks(projectId, userId, filters, {
      page,
      limit,
    });

    res.status(200).json({
      success: true,
      data: result,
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
