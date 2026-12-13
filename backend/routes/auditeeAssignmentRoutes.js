import express from "express";
import mongoose from "mongoose";
import { createHash } from "node:crypto";
import asyncHandler from "../middleware/asyncHandler.js";
import AuditeeAssignment from "../models/AuditeeAssignment.js";
import Location from "../models/Location.js";
import Prakalpa from "../models/Prakalpa.js";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";
import ApiResponse from "../utils/ApiResponse.js";

const router = express.Router();
const active = { $ne: false };
const clean = value => typeof value === "string" ? value.trim() : "";
const key = value => clean(value).normalize("NFC").toLowerCase();

function assignmentId(locationId, sublocation, auditArea) {
  return createHash("sha256").update(JSON.stringify([
    String(locationId), key(sublocation), key(auditArea),
  ])).digest("hex");
}

router.get("/", asyncHandler(async (_req, res) => {
  const records = await AuditeeAssignment.find()
    .sort({ updatedAt: -1 })
    .populate("locationId", "name prakalpa sublocations active")
    .populate("auditeeId", "name email active")
    .lean();
  res.json(new ApiResponse(200, "Auditee assignments", records));
}));

router.put("/", asyncHandler(async (req, res) => {
  const { locationId, auditeeId, expectedRevision } = req.body ?? {};
  if (!mongoose.isObjectIdOrHexString(locationId) || !mongoose.isObjectIdOrHexString(auditeeId) ||
      (expectedRevision != null && (typeof expectedRevision !== "string" || !Number.isFinite(Date.parse(expectedRevision))))) {
    throw new AppError("Select a location and an active user.", 400);
  }
  const [location, auditee] = await Promise.all([
    Location.findOne({ _id: locationId, active }).lean(),
    User.findOne({ _id: auditeeId, active: true }).select("_id").lean(),
  ]);
  if (!location || !auditee) throw new AppError("The selected location or user is no longer active.", 409);
  const project = await Prakalpa.findOne({ name: location.prakalpa, active }).select("auditAreas").lean();
  const requestedArea = clean(req.body.auditArea);
  const auditArea = project?.auditAreas?.find(area => key(area) === key(requestedArea));
  const requestedSublocation = clean(req.body.sublocation);
  const sublocation = requestedSublocation
    ? location.sublocations?.find(name => key(name) === key(requestedSublocation))
    : "";
  if (!auditArea || sublocation === undefined) throw new AppError("Select an applicable audit area and a valid sublocation.", 400);

  const _id = assignmentId(location._id, sublocation, auditArea);
  const fields = { locationId: location._id, sublocation, auditArea, auditeeId: auditee._id, updatedBy: req.user._id };
  if (expectedRevision != null) {
    const updated = await AuditeeAssignment.findOneAndUpdate(
      { _id, updatedAt: new Date(expectedRevision) },
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!updated) throw new AppError("This assignment changed. Refresh the list before replacing the Auditee.", 409);
    return res.json(new ApiResponse(200, "Auditee updated", updated));
  }
  try {
    const created = await AuditeeAssignment.create({ _id, ...fields });
    res.status(201).json(new ApiResponse(201, "Auditee assigned", created));
  } catch (error) {
    if (error?.code === 11000) throw new AppError("This location and area already has an Auditee. Use Change Auditee to replace the assignment.", 409);
    throw error;
  }
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  if (!/^[a-f0-9]{64}$/.test(req.params.id) || typeof req.query.revision !== "string" ||
      !Number.isFinite(Date.parse(req.query.revision))) throw new AppError("Invalid assignment revision.", 400);
  const removed = await AuditeeAssignment.findOneAndDelete({
    _id: req.params.id, updatedAt: new Date(req.query.revision),
  });
  if (!removed) throw new AppError("This assignment changed. Refresh the list before removing it.", 409);
  res.json(new ApiResponse(200, "Auditee assignment removed", null));
}));

export default router;
