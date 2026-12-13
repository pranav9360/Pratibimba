import AuditPlan from "../models/AuditPlan.js";
import ScheduledAudit from "../models/ScheduledAudit.js";
import Report from "../models/Report.js";
import AppError from "../utils/AppError.js";

const indiaMonth = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "numeric",
});

export function assessmentYearForAudit(date) {
  const value = new Date(date);
  if (!date || Number.isNaN(value.getTime())) throw new AppError("A valid audit planning period is required.", 400);
  const parts = Object.fromEntries(indiaMonth.formatToParts(value).map(({ type, value }) => [type, value]));
  return Number(parts.year) - Number(Number(parts.month) < 4);
}

export function formatAuditNumber(year, serial) {
  return `IQAN${String(year).slice(-2)}${String(serial).padStart(3, "0")}`;
}

async function getSeries(date) {
  const year = assessmentYearForAudit(date);
  const prefix = `IQAN${String(year).slice(-2)}`;
  const pattern = new RegExp(`^${prefix}[0-9]{3,}$`, "i");
  const records = await Promise.all([AuditPlan, ScheduledAudit, Report].map(Model =>
    Model.find({ iqaNumber: pattern }, "iqaNumber").lean()
  ));
  const highest = records.flat().reduce((max, record) => {
    const serial = Number(record.iqaNumber.slice(prefix.length));
    return Number.isSafeInteger(serial) ? Math.max(max, serial) : max;
  }, 0);
  return { year, highest, counters: AuditPlan.db.collection("auditnumbercounters") };
}

export async function previewNextAuditNumber(date) {
  const { year, highest, counters } = await getSeries(date);
  const counter = await counters.findOne({ _id: year });
  return formatAuditNumber(year, Math.max(highest, counter?.lastSerial ?? 0) + 1);
}

export async function reserveAuditNumber(date) {
  const { year, highest, counters } = await getSeries(date);
  // Recheck imported IDs at each allocation and reserve the next value in a single atomic update.
  const update = [{ $set: { lastSerial: { $add: [{ $max: [{ $ifNull: ["$lastSerial", 0] }, highest] }, 1] } } }];
  const options = { upsert: true, returnDocument: "after" };
  let counter;
  try {
    counter = await counters.findOneAndUpdate({ _id: year }, update, options);
  } catch (error) {
    if (error.code !== 11000) throw error;
    counter = await counters.findOneAndUpdate({ _id: year }, update, { ...options, upsert: false });
  }
  if (!counter || !Number.isSafeInteger(counter.lastSerial)) {
    throw new AppError("Unable to reserve the next audit serial.", 500);
  }
  return formatAuditNumber(year, counter.lastSerial);
}
