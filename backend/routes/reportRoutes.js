import express from "express";

import authenticate from "../middleware/authMiddleware.js";
import authorize from "../middleware/authorize.js";

import {
  createReport,
  getReports,
  downloadReportPDF,
  downloadIqaSummaryPDF,
  getReportById,
  updateReport,
  sendReportEmail,
  sendIQAReportsEmail,
  sendReportToPrakalpa,
  submitPrakalpaCorrectiveAction,
  returnReportToPrakalpa,
  verifyAndCloseReport,
  closeVerifiedReport,
} from "../controllers/reportController.js";

import { actionEvidenceUpload, uploadReportActionEvidence, downloadReportActionEvidence, withdrawReportActionEvidence } from "../controllers/reportActionEvidenceController.js";

const router = express.Router();
router.get("/iqa/:iqaNumber/summary-pdf", authenticate, downloadIqaSummaryPDF);
router.post("/:id/action-evidence", authenticate, actionEvidenceUpload.single("file"), uploadReportActionEvidence);
router.delete("/:id/action-evidence/:fileId", authenticate, withdrawReportActionEvidence);
router.get("/:id/action-evidence/:fileId", authenticate, downloadReportActionEvidence);

router.get(
  "/",
  authenticate,
  getReports
);

router.get(
  "/:id/pdf",
  authenticate,
  downloadReportPDF
);

// ===========================
// Send all IQR PDFs for an IQA
// ===========================

router.post(
  "/iqa/:iqaNumber/send-email",
  authenticate,
  sendIQAReportsEmail
);

router.get(
  "/:id",
  authenticate,
  getReportById
);

router.post(
  "/",
  authenticate,
  createReport
);


// ===========================
// Official IQR → Prakalpa
// ===========================

router.patch(
  "/:id/send-to-prakalpa",
  authenticate,
  authorize("audit_coordinator"),
  sendReportToPrakalpa
);


// ===========================
// Prakalpa corrective action
// ===========================

router.patch(
  "/:id/submit-action",
  authenticate,
  submitPrakalpaCorrectiveAction
);


// ===========================
// Coordinator verification
// ===========================

router.patch(
  "/:id/return-to-prakalpa",
  authenticate,
  returnReportToPrakalpa
);

router.patch(
  "/:id/verify-close",
  authenticate,
  verifyAndCloseReport
);


router.patch("/:id/close-verified", authenticate, closeVerifiedReport);

router.patch(
  "/:id",
  authenticate,
  updateReport
);

// ===========================
// Send Report Email
// ===========================

router.post(
  "/:id/send-email",
  authenticate,
  sendReportEmail
);

export default router;