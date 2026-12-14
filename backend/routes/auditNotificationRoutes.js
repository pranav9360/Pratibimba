import express from "express";
import authenticate from "../middleware/authMiddleware.js";
import authorize from "../middleware/authorize.js";
import asyncHandler from "../utils/asyncHandler.js";
import ApiResponse from "../utils/ApiResponse.js";
import AppError from "../utils/AppError.js";
import AuditNotification from "../models/AuditNotification.js";
import Receipt from "../models/AuditNotificationReceipt.js";
import Settings from "../models/AuditNotificationSettings.js";
import { deliveryCounts, getNotificationSettings } from "../services/auditNotificationQueue.js";
import { events } from "../services/auditNotificationPolicy.js";

const router = express.Router();
router.use(authenticate);

router.get("/receipts/:id", asyncHandler(async (req, res) => {
  if (!/^[0-9a-f]{24}$/i.test(req.params.id)) throw new AppError("Receipt not found.", 404);
  const receipt = await Receipt.findOne({ _id: req.params.id, actor: req.user._id, expiresAt: { $gt: new Date() } }).lean();
  if (!receipt) throw new AppError("Receipt not found.", 404);
  const jobs = await AuditNotification.find({ _id: { $in: receipt.jobs } }).select("status").lean();
  res.json(new ApiResponse(200, "Notification delivery status", deliveryCounts(jobs.map(job => job.status))));
}));

router.use(authorize("super_admin"));

router.get("/", asyncHandler(async (_req, res) => {
  const [settings, records] = await Promise.all([
    getNotificationSettings(),
    AuditNotification.find().sort({ createdAt: -1 }).limit(100).select("-message").lean(),
  ]);
  res.json(new ApiResponse(200, "Audit notification settings", { settings, records, events }));
}));

router.put("/", asyncHandler(async (req, res) => {
  const { enabled, ncDays, ofiDays, reminderDays, disabledEvents, templates } = req.body || {};
  const known = key => Object.hasOwn(events, key);
  if (typeof enabled !== "boolean" || ![ncDays, ofiDays, reminderDays].every(value =>
    Number.isInteger(value) && value > 0 && value <= 730) || reminderDays > 729
    || !Array.isArray(disabledEvents) || !disabledEvents.every(known)
    || !templates || Array.isArray(templates) || typeof templates !== "object"
    || !Object.entries(templates).every(([key, text]) => known(key) && typeof text === "string" && text.length <= 3000)) {
    throw new AppError("Enter valid deadlines, reminder timing and notification rules.", 400);
  }
  const current = await getNotificationSettings();
  const settings = await Settings.findByIdAndUpdate("audit", {
    $set: { enabled, ncDays, ofiDays, reminderDays, disabledEvents: [...new Set(disabledEvents)], templates,
      ...(enabled && !current.enabled ? { enabledAt: new Date() } : {}) },
  }, { upsert: true, runValidators: true, new: true });
  res.json(new ApiResponse(200, "Audit notification settings saved", settings));
}));

router.post("/:id/retry", asyncHandler(async (req, res) => {
  if (!/^[0-9a-f]{64}$/.test(req.params.id)) throw new AppError("Invalid message ID.", 400);
  const job = await AuditNotification.findOneAndUpdate({ _id: req.params.id, status: "failed" },
    { $set: { status: "queued" }, $unset: { error: "" } });
  if (!job) throw new AppError("Only failed messages can be retried.", 409);
  res.json(new ApiResponse(200, "Notification queued for retry"));
}));

export default router;
