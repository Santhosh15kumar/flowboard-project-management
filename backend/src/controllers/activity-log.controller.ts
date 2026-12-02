import type { Request, Response } from "express";
import {
  getProjectActivity,
  ActivityLogServiceError,
} from "../services/activity-log.service.js";

function getPositiveId(value: string | string[] | undefined): number | null {
  if (typeof value !== "string") return null;

  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function getActivity(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const projectId = getPositiveId(req.params.id);

    if (projectId === null) {
      res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
      return;
    }

    const activity = await getProjectActivity(projectId, req.user.id);

    res.status(200).json({
      success: true,
      message: "Project activity retrieved successfully",
      data: activity,
    });
  } catch (error) {
    if (error instanceof ActivityLogServiceError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Failed to retrieve project activity",
    });
  }
}
