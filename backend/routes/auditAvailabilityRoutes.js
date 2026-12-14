import express from "express";
import mongoose from "mongoose";
import authenticate from "../middleware/authMiddleware.js";
import asyncHandler from "../middleware/asyncHandler.js";
import ApiResponse from "../utils/ApiResponse.js";
import AppError from "../utils/AppError.js";
import User from "../models/User.js";
import AnnualAuditScope from "../models/AnnualAuditScope.js";
import Request from "../models/AuditAvailabilityRequest.js";
import { notificationFeedback, queueNotification } from "../services/auditNotificationQueue.js";

const router = express.Router();
router.use(authenticate);
const coordinator = user => user.role === "audit_coordinator" || (user.role === "admin" && user.additionalCoordinator);
const contact = "name email";
const message = (row, body) => ({
  reference: String(row.year), prakalpa: row.prakalpa, body, path: "/audit-availability",
  button: "View audit availability", lines: [[row.prakalpa, row.location, row.sublocation, row.area].filter(Boolean).join(" · ")],
});

router.get("/", asyncHandler(async (req, res) => {
  const records = await Request.find({ $or: [{ coordinator: req.user._id }, { sme: req.user._id }] })
    .populate("coordinator sme", "name").sort({ createdAt: -1 }).limit(200).lean();
  res.json(new ApiResponse(200, "Audit availability", { records, userId: String(req.user._id), canRequest: Boolean(coordinator(req.user)) }));
}));

router.post("/", asyncHandler(async (req, res) => {
  if (!coordinator(req.user)) throw new AppError("Only an Audit Coordinator can request availability.", 403);
  const { year, prakalpa, location, sublocation = "", area, email } = req.body || {};
  if (!Number.isInteger(year) || year < 2000 || year > 2099 ||
      ![prakalpa, location, sublocation, area, email].every(value => typeof value === "string" && value.length <= 250)) {
    throw new AppError("Enter a valid scope entry and SME email.", 400);
  }
  const [scope, sme] = await Promise.all([
    AnnualAuditScope.findOne({ _id: year, status: "published" }).lean(),
    User.findOne({ email: email.trim().toLowerCase(), active: true }).select(contact).lean(),
  ]);
  if (!scope?.entries.some(row => String(row.coordinatorId) === String(req.user._id) &&
    row.prakalpa === prakalpa && row.location === location && (row.sublocation || "") === sublocation && row.auditAreas.includes(area))) {
    throw new AppError("Select an audit area in your published scope.", 403);
  }
  if (!sme) throw new AppError("No active account matches that email.", 400);
  let record;
  try {
    record = await Request.create({ year, prakalpa, location, sublocation, area, coordinator: req.user._id, sme: sme._id });
  } catch (error) {
    if (error.code === 11000) throw new AppError("Availability was already requested for this assignment.", 409);
    throw error;
  }
  await notificationFeedback(res, settings => queueNotification("smeRequest", String(record._id), [sme],
    message(record, "Please confirm whether you can lead this audit. Choose a quarter or indicate that you are unavailable."), settings));
  res.status(201).json(new ApiResponse(201, "Availability requested", record));
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw new AppError("Invalid request ID.", 400);
  const { decision, quarter, remarks = "" } = req.body || {};
  if (!["available", "unavailable"].includes(decision) ||
      (decision === "available" && ![1, 2, 3, 4].includes(quarter)) ||
      typeof remarks !== "string" || remarks.length > 500) throw new AppError("Enter a valid availability response.", 400);
  const record = await Request.findOneAndUpdate({ _id: req.params.id, sme: req.user._id, decision: "pending" }, {
    decision, quarter: decision === "available" ? quarter : null, remarks,
  }, { new: true, runValidators: true });
  if (!record) throw new AppError("No pending request found.", 404);
  await notificationFeedback(res, async settings => {
    const recipient = await User.findOne({ _id: record.coordinator, active: true }).select(contact).lean();
    return queueNotification("smeResponse", String(record._id), [recipient || { name: "Audit Coordinator" }],
      message(record, req.user.name + (record.quarter ? " confirmed availability for Q" + record.quarter + "." : " indicated they are unavailable.") +
        (remarks ? " Remarks: " + remarks : "")), settings);
  });
  res.json(new ApiResponse(200, "Availability recorded", record));
}));

export default router;
