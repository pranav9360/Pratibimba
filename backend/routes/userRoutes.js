import express from "express";

import authenticate from "../middleware/authMiddleware.js";
import authorize from "../middleware/authorize.js";

import {
  getUsers,
  getAuditorDirectory,
  getAuditPersonDirectory,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  changeUserRole,
} from "../controllers/userController.js";

import {
  createUserValidator,
  updateUserValidator,
  changeUserRoleValidator,
} from "../validators/userValidator.js";

import auditeeAssignmentRoutes from "./auditeeAssignmentRoutes.js";

const router = express.Router();

router.use("/auditee-assignments", authenticate, authorize("super_admin", "admin"), auditeeAssignmentRoutes);

router.get(
  "/",
  authenticate,
  authorize("super_admin", "admin"),
  getUsers
);

router.get(
  "/auditor-directory",
  authenticate,
  authorize("super_admin", "admin", "audit_coordinator"),
  getAuditorDirectory
);

router.get(
  "/audit-directory",
  authenticate,
  authorize("super_admin", "admin", "audit_coordinator", "auditor"),
  getAuditPersonDirectory
);

router.get(
  "/:id",
  authenticate,
  authorize("super_admin", "admin"),
  getUserById
);

router.post(
  "/",
  authenticate,
  authorize("super_admin", "admin"),
  createUserValidator,
  createUser
);

router.patch(
  "/:id/role",
  authenticate,
  authorize("super_admin", "admin"),
  changeUserRoleValidator,
  changeUserRole
);

router.put(
  "/:id",
  authenticate,
  authorize("super_admin", "admin"),
  updateUserValidator,
  updateUser
);

router.delete(
  "/:id",
  authenticate,
  authorize("super_admin", "admin"),
  deleteUser
);

export default router;
