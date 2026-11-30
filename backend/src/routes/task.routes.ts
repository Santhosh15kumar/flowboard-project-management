import { Router } from "express";

import { authenticateToken } from "../middleware/auth.middleware.js";

import {
  create,
  getAll,
  getOne,
  update,
  remove,
} from "../controllers/task.controller.js";

const router = Router();

// All task routes require authentication.
router.use(authenticateToken);

// Project-specific task routes.
router.post("/projects/:projectId/tasks", create);
router.get("/projects/:projectId/tasks", getAll);

// Individual task routes.
router.get("/tasks/:id", getOne);
router.put("/tasks/:id", update);
router.delete("/tasks/:id", remove);

export default router;
