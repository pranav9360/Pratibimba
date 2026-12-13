import express from "express";

import authenticate from "../middleware/authMiddleware.js";
import authorize from "../middleware/authorize.js";

import {
  getCompletionEligibility,
  getScheduledAuditAreaOptions,
  getScheduledAudits,
  getScheduledAuditById,
  updateScheduledAudit,
  completeScheduledAudit,
  deleteScheduledAudit,
  markMailSent,
  sendScheduledAuditEmail,
} from "../controllers/scheduledAuditController.js";

import {
  updateScheduledAuditValidator,
} from "../validators/scheduleAuditValidator.js";

import asyncHandler from "../middleware/asyncHandler.js";
import ApiResponse from "../utils/ApiResponse.js";
import { getSchedulingAuditees } from "../services/schedulingAuditees.js";
import { getScheduledAuditById as findAuditForAuditees } from "../services/scheduledAuditService.js";

const router = express.Router();

router.get("/:id/auditees", authenticate, authorize("admin", "audit_coordinator", "auditor"), asyncHandler(async (req, res) => {
  const audit = await findAuditForAuditees(req.params.id, req.user);
  const assignments = await getSchedulingAuditees(audit, { includeLocationAreas: true });
  res.json(new ApiResponse(200, "Scheduling auditees", assignments));
}));

router.get(
  "/",
  authenticate,
  getScheduledAudits
);

router.get("/completion-eligibility", authenticate, authorize("admin", "audit_coordinator"), getCompletionEligibility);

router.get(
  "/:id",
  authenticate,
  getScheduledAuditById
);

router.get("/:id/area-options", authenticate, authorize("admin", "audit_coordinator", "auditor"), getScheduledAuditAreaOptions);

router.put(
  "/:id",
  authenticate,
  authorize(
    "admin",
    "audit_coordinator",
    "auditor"
  ),
  updateScheduledAuditValidator,
  updateScheduledAudit
);

/*
 * Explicit completion action.
 */
router.patch(
  "/:id/complete",
  authenticate,
  authorize(
    "admin",
    "audit_coordinator"
  ),
  completeScheduledAudit
);

router.post(
  "/:id/send-email",
  authenticate,
  authorize(
    "admin",
    "audit_coordinator"
  ),
  sendScheduledAuditEmail
);

router.patch(
  "/:id/mail-sent",
  authenticate,
  authorize(
    "admin",
    "audit_coordinator"
  ),
  markMailSent
);

router.delete(
  "/:id",
  authenticate,
  authorize(
    "admin",
    "audit_coordinator"
  ),
  deleteScheduledAudit
);

export default router;
