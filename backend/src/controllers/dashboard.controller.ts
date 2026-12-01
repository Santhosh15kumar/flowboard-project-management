import type { Request, Response } from "express";
import { getDashboardStats } from "../services/dashboard.service.js";

export async function getStats(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const stats = await getDashboardStats(userId);

    res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (error) {
    console.error("Dashboard statistics error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve dashboard statistics",
    });
  }
}
