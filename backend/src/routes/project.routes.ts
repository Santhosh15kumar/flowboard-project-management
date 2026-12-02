import { Router } from "express";
import {
  create,
  getAll,
  getOne,
  update,
  remove,
} from "../controllers/project.controller.js";
import {
  getMembers,
  addMember,
  removeMember,
} from "../controllers/project-member.controller.js";
import {
  getComments,
  addComment,
  editComment,
  removeComment,
} from "../controllers/comment.controller.js";
import { getActivity } from "../controllers/activity-log.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticateToken);

router.post("/", create);
router.get("/", getAll);
router.get("/:id", getOne);
router.put("/:id", update);
router.delete("/:id", remove);

router.get("/:id/members", getMembers);
router.post("/:id/members", addMember);
router.delete("/:id/members/:userId", removeMember);

router.get("/:id/tasks/:taskId/comments", getComments);
router.post("/:id/tasks/:taskId/comments", addComment);
router.put("/:id/tasks/:taskId/comments/:commentId", editComment);
router.delete("/:id/tasks/:taskId/comments/:commentId", removeComment);
router.get("/:id/activity", getActivity);

export default router;
