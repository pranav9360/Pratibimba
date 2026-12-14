import { notificationFeedback } from "../services/auditNotificationQueue.js";
import { scopePublished } from "../services/auditNotifications.js";
import express from "express";
import mongoose from "mongoose";
import authenticate from "../middleware/authMiddleware.js";
import authorize from "../middleware/authorize.js";
import asyncHandler from "../middleware/asyncHandler.js";
import AnnualAuditScope from "../models/AnnualAuditScope.js";
import Prakalpa from "../models/Prakalpa.js";
import Location from "../models/Location.js";
import User from "../models/User.js";
import ApiResponse from "../utils/ApiResponse.js";
import AppError from "../utils/AppError.js";

const router = express.Router();
const readYear = value => {
  if (!/^20\d{2}$/.test(value)) throw new AppError("Invalid financial year.", 400);
  return Number(value);
};
const key = (...parts) => JSON.stringify(parts);

router.get("/:year", authenticate, authorize("super_admin", "admin", "audit_coordinator"), asyncHandler(async (req, res) => {
  const year = readYear(req.params.year);
  let scope = await AnnualAuditScope.findById(year).lean();
  if (req.user.role === "audit_coordinator") {
    scope = scope?.status === "published"
      ? { ...scope, entries: scope.entries.filter(row => String(row.coordinatorId) === String(req.user._id)) }
      : null;
  }
  res.json(new ApiResponse(200, "Annual audit scope", scope));
}));

router.put("/:year", authenticate, authorize("super_admin", "admin"), asyncHandler(async (req, res) => {
  const year = readYear(req.params.year);
  const { revision, entries, status } = req.body || {};
  if (!Number.isSafeInteger(revision) || revision < 0 || !Array.isArray(entries) || entries.length > 2000 ||
      !["draft", "published"].includes(status) || (status === "published" && !entries.length)) {
    throw new AppError("Invalid scope revision, selection, or status.", 400);
  }
  const [prakalpas, locations, coordinators] = await Promise.all([
    Prakalpa.find({ active: { $ne: false } }).select("name auditAreas").lean(),
    Location.find({ active: { $ne: false } }).select("prakalpa name sublocations").lean(),
    User.find({ active: true, $or: [{ role: "audit_coordinator" }, { role: "admin", additionalCoordinator: true }] }).select("_id").lean(),
  ]);
  const areasByPrakalpa = new Map(prakalpas.map(row => [row.name, row.auditAreas]));
  const locationsByKey = new Map(locations.map(row => [key(row.prakalpa, row.name), row]));
  const coordinatorIds = new Set(coordinators.map(row => String(row._id)));
  const seen = new Set();
  const snapshot = entries.map(row => {
    if (!row || typeof row.prakalpa !== "string" || typeof row.location !== "string" ||
        typeof row.sublocation !== "string" ||
        ((status === "published" || row.coordinatorId) &&
          (!mongoose.isObjectIdOrHexString(row.coordinatorId) || !coordinatorIds.has(row.coordinatorId)))) {
      throw new AppError("Choose an active audit coordinator for every selected location.", 400);
    }
    const { prakalpa, location, sublocation, coordinatorId } = row;
    const id = key(prakalpa, location, sublocation);
    const registered = locationsByKey.get(key(prakalpa, location));
    if (!registered || (sublocation && !registered.sublocations?.includes(sublocation)) || seen.has(id)) {
      throw new AppError("Select distinct, active locations or sublocations from the register.", 400);
    }
    seen.add(id);
    const auditAreas = [...new Set((areasByPrakalpa.get(prakalpa) || []).map(area => area.trim()).filter(Boolean))];
    if (!areasByPrakalpa.has(prakalpa) || (status === "published" && !auditAreas.length)) {
      throw new AppError(`Check the active Prakalpa and applicable audit areas for ${prakalpa}.`, 400);
    }
    return { prakalpa, location, sublocation, coordinatorId: coordinatorId || null, auditAreas };
  });

  const change = { revision: revision + 1, status, entries: snapshot };
  let saved;
  if (revision === 0) {
    try {
      saved = await AnnualAuditScope.create({ _id: year, ...change });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  } else {
    saved = await AnnualAuditScope.findOneAndUpdate(
      { _id: year, revision, status: "draft" }, { $set: change }, { new: true, runValidators: true }
    );
  }
  if (!saved) throw new AppError("This scope changed or has been published. Reload it before continuing.", 409);
  if (saved.status === "published") await notificationFeedback(res, settings => scopePublished(saved, settings));
  res.json(new ApiResponse(200, "Annual audit scope saved", saved));
}));

export default router;
