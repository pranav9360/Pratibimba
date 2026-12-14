import { createHash } from "node:crypto";
import Settings from "../models/AuditNotificationSettings.js";
import AuditPlan from "../models/AuditPlan.js";
import ScheduledAudit from "../models/ScheduledAudit.js";
import AnnualAuditScope from "../models/AnnualAuditScope.js";
import AuditFinding from "../models/AuditFinding.js";
import ConsolidatedFinding from "../models/ConsolidatedFinding.js";
import User from "../models/User.js";
import ZeroFindingDeclaration from "../models/ZeroFindingDeclaration.js";
import Report from "../models/Report.js";
import { managerAssignments, managerRoleFilter } from "./managerAssignments.js";
import { getSchedulingAuditees } from "./schedulingAuditees.js";
import { notificationEnabled, queueNotification } from "./auditNotificationQueue.js";
import { indiaDay } from "./auditNotificationPolicy.js";

const missing = name => ({ name });
const list = value => Array.isArray(value) ? value : [];
const identifier = row => String(row?._id || "");
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const location = row => [row.prakalpa, row.location, row.sublocation].filter(Boolean).join(" · ");
const dateLabel = day => day ? new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric",
}).format(new Date(day + "T00:00:00Z")) : "Unavailable";

async function assignedUser(id, name, role, label) {
  if (id) return await User.findOne({ _id: id, active: true }).select("name email").lean() || missing(label);
  if (!name) return missing(label);
  const matches = await User.find({ name: name.trim(), active: true, ...role }).select("name email").limit(2).lean();
  return matches.length === 1 ? matches[0] : missing(label + " (" + name + ")");
}

const coordinator = audit => assignedUser(audit.coordinatorId, audit.auditCoordinator, {
  $or: [{ role: "audit_coordinator" }, { role: "admin", additionalCoordinator: true }],
}, "Audit Coordinator");
const lead = audit => assignedUser(audit.leadAuditorId, audit.leadAuditor, {
  $or: [{ role: { $in: ["auditor", "audit_coordinator"] } }, { role: "admin", additionalCoordinator: true }],
}, "Lead Auditor");

async function managers(prakalpa) {
  const users = await User.find({ ...managerRoleFilter, active: true, $and: [
    { $or: [{ prakalpa }, { assignedPrakalpas: prakalpa }] },
  ] }).select("name email role additionalManager prakalpa assignedPrakalpas").lean();
  const matching = users.filter(user => {
    try { return managerAssignments(user).includes(prakalpa); } catch { return false; }
  });
  return matching.length ? matching : [missing("Manager or Principal (" + prakalpa + ")")];
}

async function auditees(audit) {
  const assigned = await getSchedulingAuditees(audit, { includeContact: true });
  const registered = new Set(assigned.map(row => row.auditArea.normalize("NFC").toLowerCase()));
  return [...assigned, ...list(audit.auditAreas)
    .filter(area => !registered.has(area.trim().normalize("NFC").toLowerCase()))
    .map(area => missing("Auditee (" + area + ")"))];
}

async function correctiveOwners(audit, report) {
  const areas = list(report.auditAreas).map(area => area.trim().normalize("NFC").toLowerCase());
  const assigned = await getSchedulingAuditees({ ...audit, auditAreas: report.auditAreas }, { includeContact: true });
  const byEmail = new Map();
  for (const entry of assigned) {
    const email = entry.email?.trim().toLowerCase();
    if (!email) continue;
    const owner = byEmail.get(email) || { ...entry, areas: new Set() };
    owner.areas.add(entry.auditArea.trim().normalize("NFC").toLowerCase());
    byEmail.set(email, owner);
  }
  const owners = [...byEmail.values()].filter(owner => areas.length && areas.every(area => owner.areas.has(area)));
  return owners.length ? owners : managers(audit.prakalpa);
}

function send(settings, event, key, recipients, audit, body, options = {}) {
  const reference = audit.iqaNumber || audit.prakalpa || "";
  return queueNotification(event, key, recipients, {
    reference, prakalpa: audit.prakalpa, body, path: "/scheduled-audits",
    button: "View scheduled audits", lines: [location(audit)].filter(Boolean),
    ...options,
  }, settings);
}

function quarterOf(plan) {
  const day = indiaDay(plan.auditPlannedDate);
  const month = Number(day.slice(5, 7));
  return plan.planningQuarter || (month ? Math.floor(((month + 8) % 12) / 3) + 1 : null);
}

function planningLine(plan) {
  const quarter = quarterOf(plan);
  return [location(plan), list(plan.auditAreas).join(", "), quarter ? "Q" + quarter : "Quarter to be confirmed",
    plan.leadAuditor && "Lead Auditor: " + plan.leadAuditor].filter(Boolean).join(" — ");
}

export async function scopePublished(scope, settings) {
  const jobs = [];
  const plans = await AuditPlan.find({ $or: [{ planningYear: scope._id }, {
    auditPlannedDate: { $gte: new Date(scope._id + "-04-01"), $lt: new Date((scope._id + 1) + "-04-01") },
  }] }).lean();
  const groups = new Map();
  for (const entry of scope.entries) {
    const group = groups.get(entry.prakalpa) || [];
    group.push(entry);
    groups.set(entry.prakalpa, group);
  }
  for (const [prakalpa, entries] of groups) {
    const contacts = new Map();
    for (const entry of entries) {
      const id = String(entry.coordinatorId || "");
      if (!contacts.has(id)) contacts.set(id, await assignedUser(id, "", {}, "Audit Coordinator"));
    }
    const linesFor = rows => rows.flatMap(row => list(row.auditAreas).map(area => {
      const related = plans.filter(plan => plan.prakalpa === row.prakalpa && plan.location === row.location &&
        (plan.sublocation || "") === (row.sublocation || "") && list(plan.auditAreas).includes(area));
      const quarters = [...new Set(related.map(quarterOf).filter(Boolean))].sort();
      return [location(row), area, quarters.length ? quarters.map(quarter => "Q" + quarter).join(", ") : "Quarter to be confirmed",
        "Coordinator: " + (contacts.get(String(row.coordinatorId || ""))?.name || "Unassigned")].join(" — ");
    }));
    const key = [scope._id, scope.revision, prakalpa];
    const body = "The annual audit scope is confirmed. The Lead Auditor will coordinate the exact dates.";
    jobs.push(...await send(settings, "scope", key, await managers(prakalpa), { prakalpa }, body, {
      reference: scope._id + "–" + (scope._id + 1), path: "/scheduled-audits", button: "View scheduled audits", lines: linesFor(entries),
    }));
    for (const id of new Set(entries.map(entry => String(entry.coordinatorId || "")))) {
      const user = contacts.get(id);
      const lines = linesFor(entries.filter(entry => String(entry.coordinatorId) === id));
      jobs.push(...await send(settings, "scope", [...key, id], [user], { prakalpa }, body, {
        reference: scope._id + "–" + (scope._id + 1), path: "/annual-audit-scope", button: "View annual scope", lines,
      }));
    }
  }
  return jobs;
}

export async function planChanged(plan, previous, settings) {
  const jobs = [];
  const key = [identifier(plan), plan.updatedAt];
  if (plan.leadAuditorId && String(plan.leadAuditorId) !== String(previous?.leadAuditorId || "")) {
    jobs.push(...await send(settings, "lead", key, [await lead(plan)], plan,
      "Please coordinate the audit dates with the Prakalpa Manager or Principal.", {
        path: "/audit-plan", button: "View audit plan", lines: [planningLine(plan)],
      }));
    if (previous?.leadAuditorId) jobs.push(...await send(settings, "lead", [...key, "previous"],
      [await lead(previous)], plan, "You have been replaced as Lead Auditor for this audit.", {
        path: "/audit-plan", button: "View audit plan", lines: [planningLine(plan)],
      }));
  }
  if (quarterOf(plan) && (!previous || quarterOf(previous) !== quarterOf(plan) || previous.planningYear !== plan.planningYear)) {
    jobs.push(...await send(settings, "plan", key, await managers(plan.prakalpa), plan,
      "The planning quarter is shown below. Exact dates will follow once the audit is scheduled.", {
        path: "/scheduled-audits", button: "View scheduled audits",
        lines: [...(previous ? ["Previous plan: " + planningLine(previous)] : []), planningLine(plan)],
      }));
  }
  return jobs;
}

async function schedulePeople(audit) {
  const auditors = list(audit.auditors).filter(name => name !== audit.leadAuditor);
  return [...await managers(audit.prakalpa), await coordinator(audit), await lead(audit),
    ...await auditees(audit), ...await Promise.all(auditors.map(name =>
      assignedUser(null, name, { role: "auditor" }, "Auditor")))];
}

export async function scheduleChanged(event, audit, previous, settings) {
  if (!audit) return [];
  const signature = row => hash([row.startDate, row.endDate, row.auditAreas, row.auditors,
    row.externalAuditors, row.leadAuditor, row.location, row.sublocation]);
  if (previous && signature(previous) === signature(audit)) return [];
  const dateRange = row => [dateLabel(indiaDay(row.startDate)), dateLabel(indiaDay(row.endDate))].join(" to ");
  const lines = [location(audit), "Audit dates: " + dateRange(audit),
    "Audit areas: " + list(audit.auditAreas).join(", "), "Lead Auditor: " + (audit.leadAuditor || "Unassigned"),
    "Auditors: " + [...list(audit.auditors), ...list(audit.externalAuditors).map(person => person.name)].join(", ")];
  if (previous) lines.push("Previous dates: " + dateRange(previous));
  const people = await schedulePeople(audit);
  if (previous) people.push(...await schedulePeople(previous));
  const body = event === "cancelled" ? "The dates below have been cancelled. Revised dates will be shared when available."
    : "Please prepare the relevant records. Open Scheduled Audits for audit details and Mugilu checklist links.";
  return send(settings, event, [identifier(audit), audit.updatedAt, signature(audit)], people, audit, body, { lines });
}

export async function auditCompleted(audit, settings) {
  const declaration = await ZeroFindingDeclaration.findOne({ scheduledAudit: audit._id, status: "approved" }).lean();
  if (declaration) return allClear(String(audit._id), declaration, settings);
  return reportBundle(audit, settings, "released");
}

export async function canDeliverReport(event, audit, report, email) {
  if (event === "action") {
    const users = await correctiveOwners(audit, report);
    return users.some(user => user.email?.trim().toLowerCase() === email);
  }
  const users = await managers(audit.prakalpa);
  if (event === "final" || event === "allClear") users.push(await lead(audit), await coordinator(audit));
  return users.some(user => user.email?.trim().toLowerCase() === email);
}

export async function auditHandoff(auditId, key, settings) {
  const audit = await ScheduledAudit.findById(auditId).lean();
  if (!audit) return [];
  return send(settings, "submitted", [identifier(audit), key], [await coordinator(audit)], audit,
    "The audit submissions are ready for Coordinator review.", { button: "View audit" });
}

function reportLine(report) {
  const severity = report.severity === "non_conformance" ? "Non-Conformance" : "Opportunity for Improvement";
  return [report.iqrNumber, severity, report.correctiveActionDueOn && "Due " + dateLabel(report.correctiveActionDueOn)].filter(Boolean).join(" · ");
}

async function reportBundle(audit, settings, event) {
  if (audit.status !== "completed") return [];
  const scoped = { scheduledAudit: audit._id };
  const [reports, legacyPending, consolidatedPending] = await Promise.all([
    Report.find(scoped).sort({ iqrNumber: 1 }).lean(),
    AuditFinding.exists({ ...scoped, status: { $ne: "DRAFT" }, workflowStatus: {
      $nin: ["converted_to_report", "discarded_by_coordinator", "discarded_by_lead"],
    } }),
    ConsolidatedFinding.exists({ ...scoped, workflowStatus: { $ne: "converted_to_report" } }),
  ]);
  if (!reports.length || legacyPending || consolidatedPending || reports.some(report => !report.sentToPrakalpaAt)) return [];
  if (event === "final" && reports.some(report => report.status !== "closed")) return [];
  const people = await managers(audit.prakalpa);
  if (event === "final") people.push(await lead(audit), await coordinator(audit));
  return send(settings, event, [identifier(audit), reports.map(identifier)], people, audit,
    event === "final" ? "All issued findings have been closed. The final summary records the actions and closure dates."
      : "The verified findings are available. Please coordinate corrective action for the open findings.", {
      path: "/all-reports", button: "View audit reports", lines: [location(audit), ...reports.map(reportLine)],
      pdf: { kind: "summary", ids: reports.map(identifier), final: event === "final" },
    });
}

export async function reportEvent(event, report, settings, remarks) {
  const audit = report?.scheduledAudit && await ScheduledAudit.findById(report.scheduledAudit).lean();
  if (!audit) return [];
  if (event === "final") return reportBundle(audit, settings, event);
  const affected = () => correctiveOwners(audit, report);
  let people, body;
  if (event === "action") {
    people = await affected();
    body = "Please submit corrective action and supporting evidence for the verified finding by the due date shown.";
  } else if (event === "actionSubmitted") {
    people = [await lead(audit)];
    body = "Corrective action and evidence are ready for verification.";
  } else if (event === "actionVerified") {
    people = [await coordinator(audit)];
    body = "The corrective action has been verified. Please complete closure in Pratibimba.";
  } else if (event === "actionReturned") {
    people = await affected();
    body = "Please revise the corrective action in Pratibimba.";
  } else if (event === "reportReturned") {
    people = [await lead(audit)];
    body = "Please review the Coordinator’s comments and revise the finding.";
  } else {
    const pending = report.workflowStatus === "action_submitted" ||
      (report.workflowStatus === "action_verified" && !report.correctiveActionVerifiedByLead) ? "Lead Auditor verification"
      : report.workflowStatus === "action_verified" ? "Audit Coordinator closure" : "Auditee corrective action";
    people = [...await affected(), ...await managers(audit.prakalpa), await lead(audit), await coordinator(audit)];
    body = "This finding remains open. Pending step: " + pending + ".";
  }
  const key = [identifier(report)];
  if (["actionSubmitted", "actionReturned", "actionVerified", "reportReturned"].includes(event)) key.push(report.updatedAt);
  const jobs = await send(settings, event, key, people, audit, body, {
    reference: report.iqrNumber || audit.iqaNumber, reportId: identifier(report),
    path: event === "reportReturned" ? "/lead-findings" : "/open-reports", button: "Open Pratibimba",
    lines: [location(audit), reportLine(report), remarks && "Comments: " + remarks].filter(Boolean),
    ...(event === "action" ? { pdf: { kind: "report", ids: [identifier(report)] } } : {}),
  });
  if (event === "action") jobs.push(...await reportBundle(audit, settings, "released"));
  return jobs;
}

export async function allClear(auditId, declaration, settings) {
  const audit = await ScheduledAudit.findById(auditId).lean();
  if (!audit) return [];
  if (declaration.status === "submitted") return auditHandoff(auditId, declaration.updatedAt, settings);
  if (declaration.status === "returned") return send(settings, "reportReturned", [auditId, declaration.updatedAt],
    [await lead(audit)], audit, "The Coordinator returned the All Clear declaration for revision.", {
      lines: [location(audit), declaration.coordinatorRemark].filter(Boolean),
    });
  if (declaration.status !== "approved" || audit.status !== "completed") return [];
  return send(settings, "allClear", auditId, [...await managers(audit.prakalpa), await lead(audit), await coordinator(audit)],
    audit, "The audit is complete. No non-conformances or opportunities for improvement were recorded.", {
      pdf: { kind: "allClear", ids: [auditId] },
    });
}

export async function queueTimedNotifications(settings, now = new Date()) {
  const today = indiaDay(now);
  const reports = await Report.find({
    status: "open", correctiveActionReminderOn: { $lte: today },
    sentToPrakalpaAt: { $ne: null },
  }).sort({ correctiveActionReminderOn: 1 }).lean();
  for (const report of reports) {
    await reportEvent(today > report.correctiveActionDueOn ? "overdue" : "reminder", report, settings);
  }

  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const quarter = Math.floor(((month + 8) % 12) / 3) + 1;
  const startMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const start = year + "-" + String(startMonth).padStart(2, "0") + "-01";
  if (settings.lastQuarterDigest === start || !notificationEnabled(settings, "quarter") ||
      (settings.enabledAt && indiaDay(settings.enabledAt) > start)) return;
  const planningYear = month < 4 ? year - 1 : year;
  const scope = await AnnualAuditScope.findOne({ _id: planningYear, status: "published" }).lean();
  if (!scope) return;
  const endDate = new Date(Date.UTC(year, startMonth + 2, 1));
  const plans = await AuditPlan.find({ status: { $in: ["pending", "scheduled"] }, $or: [
    { planningYear, planningQuarter: quarter },
    { planningQuarter: null, auditPlannedDate: { $gte: new Date(start), $lt: endDate } },
  ] }).lean();
  const schedules = await ScheduledAudit.find({ auditPlan: { $in: plans.map(plan => plan._id) } }).lean();
  const byPlan = new Map(schedules.map(audit => [String(audit.auditPlan), audit]));
  const recipients = new Map();
  for (const plan of plans) {
    if (!scope.entries.some(row => row.prakalpa === plan.prakalpa && row.location === plan.location &&
      (row.sublocation || "") === (plan.sublocation || ""))) continue;
    const scheduled = byPlan.get(identifier(plan));
    const people = [...await managers(plan.prakalpa), await coordinator(plan), ...await auditees(plan)];
    if (plan.leadAuditorId || plan.leadAuditor) people.push(await lead(plan));
    const line = planningLine(plan) + (scheduled ? " · " + dateLabel(indiaDay(scheduled.startDate)) : " · Awaiting scheduling");
    for (const user of people) {
      const key = user.email?.toLowerCase() || user.name;
      const digest = recipients.get(key) || { user, lines: new Set() };
      digest.lines.add(line);
      recipients.set(key, digest);
    }
  }
  for (const { user, lines } of recipients.values()) {
    await send(settings, "quarter", start, [user], {}, "Please prepare the relevant records and checklists for this quarter.", {
      reference: "Q" + quarter, path: "/scheduled-audits", button: "View scheduled audits", lines: [...lines],
    });
  }
  await Settings.updateOne({ _id: "audit" }, { $set: { lastQuarterDigest: start } });
}
