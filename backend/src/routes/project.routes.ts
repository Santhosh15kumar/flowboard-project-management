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

export default router;
