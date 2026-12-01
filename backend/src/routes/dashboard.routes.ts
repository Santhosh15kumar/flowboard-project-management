import { Router } from "express";
import { getStats } from "../controllers/dashboard.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";

const router = Router();

// Protect all dashboard routes
router.use(authenticateToken);

// GET /api/dashboard/stats
router.get("/stats", getStats);

export default router;
