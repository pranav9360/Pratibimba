import express from "express";

import authenticate from "../middleware/authMiddleware.js";
import authorize from "../middleware/authorize.js";

import {
  getAuditPlans,
  getAuditPlanById,
  createAuditPlan,
  updateAuditPlan,
  deleteAuditPlan,
  scheduleAuditPlan,
  unscheduleAuditPlan,
} from "../controllers/auditPlanController.js";

import {
  createAuditPlanValidator,
  updateAuditPlanValidator,
} from "../validators/auditPlanValidator.js";

import asyncHandler from "../middleware/asyncHandler.js";
import ApiResponse from "../utils/ApiResponse.js";
import { getSchedulingAuditees } from "../services/schedulingAuditees.js";
import { getAuditPlanById as findAuditForAuditees } from "../services/auditPlanService.js";

const router = express.Router();

router.get("/:id/auditees", authenticate, authorize("admin", "audit_coordinator", "auditor"), asyncHandler(async (req, res) => {
  const audit = await findAuditForAuditees(req.params.id, req.user);
  const assignments = await getSchedulingAuditees(audit);
  res.json(new ApiResponse(200, "Scheduling auditees", assignments));
}));

router.get(
  "/",
  authenticate,
  getAuditPlans
);

router.get(
  "/:id",
  authenticate,
  getAuditPlanById
);

router.post(
  "/",
  authenticate,
  authorize("super_admin", "admin", "audit_coordinator"),
  createAuditPlanValidator,
  createAuditPlan
);

router.put(
  "/:id",
  authenticate,
  authorize("super_admin", "admin", "audit_coordinator"),
  updateAuditPlanValidator,
  updateAuditPlan
);

router.delete(
  "/:id",
  authenticate,
  authorize("super_admin", "admin"),
  deleteAuditPlan
);

router.put(
  "/:id/schedule",
  authenticate,
  authorize(
    "admin",
    "audit_coordinator",
    "auditor"
  ),
  scheduleAuditPlan
);


router.patch(
  "/:id/unschedule",
  authenticate,
  authorize(
    "admin",
    "audit_coordinator"
  ),
  unscheduleAuditPlan
);

export default router;
