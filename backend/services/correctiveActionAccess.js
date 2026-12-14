import mongoose from "mongoose";
import AuditeeAssignment from "../models/AuditeeAssignment.js";
import Location from "../models/Location.js";
import ScheduledAudit from "../models/ScheduledAudit.js";
import { authorizedManagerPrakalpas, hasManagerRole } from "./managerAssignments.js";

const identity = value => String(value ?? "").trim().normalize("NFC").toLowerCase();
const locationKey = row => JSON.stringify([row.prakalpa, row.location, identity(row.sublocation)]);
const regex = value => new RegExp("^" + value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "iu");
export const releasedStates = [
  "sent_to_prakalpa", "returned_to_prakalpa", "action_submitted", "action_verified", "verified_closed",
];
const submitStates = ["sent_to_prakalpa", "returned_to_prakalpa"];

export async function getAuditeeAreas(user) {
  if (!mongoose.isObjectIdOrHexString(user?._id)) return new Map();
  const assignments = await AuditeeAssignment.find({ auditeeId: user._id }).lean();
  if (!assignments.length) return new Map();
  const locations = await Location.find({
    _id: { $in: assignments.map(assignment => assignment.locationId) }, active: { $ne: false },
  }).lean();
  const byId = new Map(locations.map(location => [String(location._id), location]));
  const areas = new Map();
  for (const assignment of assignments) {
    const location = byId.get(String(assignment.locationId));
    if (!location) continue;
    const target = { prakalpa: location.prakalpa, location: location.name, sublocation: assignment.sublocation || "" };
    const key = locationKey(target);
    const row = areas.get(key) || { ...target, areas: new Set() };
    row.areas.add(identity(assignment.auditArea));
    areas.set(key, row);
  }
  return areas;
}

export async function assignedAuditeeReportFilters(user, areas) {
  const assignments = areas || await getAuditeeAreas(user);
  const rows = [...assignments.values()];
  if (!rows.length) return [];
  const schedules = await ScheduledAudit.find({ $or: rows.map(row => ({
    prakalpa: row.prakalpa, location: row.location,
    ...(row.sublocation ? { sublocation: regex(row.sublocation) } : {
      $or: [{ sublocation: "" }, { sublocation: null }],
    }),
  })) }, "_id prakalpa location sublocation").lean();
  return schedules.flatMap(audit => {
    const assignment = assignments.get(locationKey(audit));
    if (!assignment) return [];
    return {
      scheduledAudit: audit._id,
      "auditAreas.0": { $exists: true },
      auditAreas: { $not: { $elemMatch: { $nin: [...assignment.areas].map(regex) } } },
      workflowStatus: { $in: releasedStates },
    };
  });
}

export function correctivePermissions(report, audit, user, managerPrakalpas, areas) {
  const role = user.role;
  const userName = identity(user.name);
  const manager = managerPrakalpas.includes(String(audit.prakalpa).trim());
  const assignment = areas.get(locationKey(audit));
  const auditee = releasedStates.includes(report.workflowStatus) &&
    Boolean(report.auditAreas?.length && report.auditAreas.every(area => assignment?.areas.has(identity(area))));
  const coordinator = Boolean(userName) && ["audit_coordinator", "admin"].includes(role) &&
    (role !== "admin" || user.additionalCoordinator === true) &&
    userName === identity(audit.auditCoordinator);
  const leadRole = ["auditor", "audit_coordinator"].includes(role) || (role === "admin" && user.additionalCoordinator);
  const lead = leadRole && (audit.leadAuditorId
    ? Boolean(user._id) && String(user._id) === String(audit.leadAuditorId)
    : Boolean(userName) && userName === identity(audit.leadAuditor));
  const open = report.status !== "closed";
  const verifiedByLead = report.correctiveActionVerifiedByLead === true;
  return {
    auditee, manager, coordinator, lead,
    submit: open && (manager || auditee) && submitStates.includes(report.workflowStatus),
    verify: open && lead && (report.workflowStatus === "action_submitted" ||
      (report.workflowStatus === "action_verified" && !verifiedByLead)),
    close: open && coordinator && report.workflowStatus === "action_verified" && verifiedByLead,
  };
}

export async function loadCorrectivePermissions(report, audit, user) {
  const managerPrakalpas = hasManagerRole(user) ? await authorizedManagerPrakalpas(user) : [];
  const assignments = managerPrakalpas.includes(String(audit.prakalpa).trim()) ? new Map() : await getAuditeeAreas(user);
  return correctivePermissions(report, audit, user, managerPrakalpas, assignments);
}

export async function withCorrectivePermissions(reports, user) {
  const ids = [...new Set(reports.flatMap(report => report.scheduledAudit ? [String(report.scheduledAudit)] : []))];
  if (!ids.length) return reports;
  const [audits, managerPrakalpas, areas] = await Promise.all([
    ScheduledAudit.find({ _id: { $in: ids } }).select("_id prakalpa location sublocation leadAuditor leadAuditorId auditCoordinator").lean(),
    hasManagerRole(user) ? authorizedManagerPrakalpas(user) : [],
    getAuditeeAreas(user),
  ]);
  const byId = new Map(audits.map(audit => [String(audit._id), audit]));
  return reports.map(report => {
    const audit = byId.get(String(report.scheduledAudit));
    return audit ? { ...(report.toJSON?.() || report), correctivePermissions: correctivePermissions(report, audit, user, managerPrakalpas, areas) } : report;
  });
}
