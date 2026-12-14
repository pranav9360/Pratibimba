import AuditeeAssignment from "../models/AuditeeAssignment.js";
import Location from "../models/Location.js";

const key = value => String(value ?? "").trim().normalize("NFC").toLowerCase();

export async function getSchedulingAuditees(audit, { includeLocationAreas = false, includeContact = false } = {}) {
  const location = await Location.findOne({
    prakalpa: audit.prakalpa,
    name: audit.location,
    active: { $ne: false },
  }).select("_id").lean();
  if (!location) return [];

  const areas = new Set((audit.auditAreas || []).map(key));
  const sublocation = key(audit.sublocation);
  const records = await AuditeeAssignment.find({ locationId: location._id })
    .select("auditArea sublocation auditeeId")
    .populate("auditeeId", includeContact ? "name active email" : "name active")
    .lean();

  return records.filter(record => key(record.sublocation) === sublocation &&
    (includeLocationAreas || areas.has(key(record.auditArea))) &&
    record.auditeeId?.active === true)
    .map(record => ({ auditArea: record.auditArea, name: record.auditeeId.name,
      ...(includeContact ? { email: record.auditeeId.email } : {}) }));
}
