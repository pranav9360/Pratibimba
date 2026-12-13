import mongoose from "mongoose";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";

const clean = value => typeof value === "string" ? value.trim() : "";
const nameKey = value => clean(value).toLowerCase();
const eligibleLead = {
  active: true,
  $or: [{ role: { $in: ["auditor", "audit_coordinator"] } }, { role: "admin", additionalCoordinator: true }],
};

export async function resolveLeadAuditor({ id, name }) {
  if (id && !mongoose.isObjectIdOrHexString(id)) throw new AppError("Select a valid Lead Auditor.", 400);
  if (!id && !clean(name)) throw new AppError("Select a Lead Auditor.", 400);
  const filter = { ...eligibleLead,
    ...(id ? { _id: id } : { name: clean(name) }) };
  const matches = await User.find(filter).select("_id name").limit(2).lean();
  if (matches.length !== 1) throw new AppError("Select an active, uniquely identified Lead Auditor.", 400);
  const lead = matches[0];
  if (id && await User.countDocuments({ ...eligibleLead, name: lead.name }) !== 1) {
    throw new AppError("The Lead Auditor name must be unique in the audit directory.", 409);
  }
  return lead;
}

export async function resolveAuditTeam({ auditors = [], teamAssignments, externalAuditors, lead, auditAreas }) {
  if (!Array.isArray(auditors) || auditors.length > 100 || auditors.some(name => !clean(name))) {
    throw new AppError("Select valid internal auditors.", 400);
  }
  const memberNames = [...new Set(auditors.map(clean))].filter(name => name !== lead.name);
  if (memberNames.length) {
    const users = await User.find({ name: { $in: memberNames }, role: "auditor", active: true }).select("name").lean();
    if (memberNames.some(name => users.filter(user => user.name === name).length !== 1)) {
      throw new AppError("Each internal auditor must identify one active Auditor account.", 400);
    }
  }
  const areasByKey = new Map((auditAreas || []).map(area => [nameKey(area), area]));
  function areas(values) {
    if (!Array.isArray(values) || !values.length || values.length > areasByKey.size ||
        values.some(area => !areasByKey.has(nameKey(area)))) {
      throw new AppError("Assign each auditor at least one area included in this audit.", 400);
    }
    return [...new Set(values.map(area => areasByKey.get(nameKey(area))))];
  }
  if (teamAssignments !== undefined && (!Array.isArray(teamAssignments) || teamAssignments.length !== memberNames.length ||
      new Set(teamAssignments.map(row => clean(row?.name))).size !== memberNames.length ||
      teamAssignments.some(row => !memberNames.includes(clean(row?.name))))) {
    throw new AppError("Provide area assignments for the selected internal auditors.", 400);
  }
  if (externalAuditors !== undefined && (!Array.isArray(externalAuditors) || externalAuditors.length > 50)) {
    throw new AppError("Enter a valid external auditor list.", 400);
  }
  return {
    auditors: [lead.name, ...memberNames],
    teamAssignments: (teamAssignments || []).map(row => ({ name: clean(row.name), auditAreas: areas(row.auditAreas) })),
    externalAuditors: (externalAuditors || []).map(row => {
      const name = clean(row?.name);
      const organisation = clean(row?.organisation);
      if (!name || !organisation || name.length > 150 || organisation.length > 200) {
        throw new AppError("Enter a name and organisation for each external auditor.", 400);
      }
      return { name, organisation, auditAreas: areas(row.auditAreas) };
    }),
  };
}
