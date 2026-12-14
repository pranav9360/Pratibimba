import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import Report from "../models/Report.js";
import ScheduledAudit from "../models/ScheduledAudit.js";
import { getReports, updateReport, sendReportToPrakalpa, verifyAndCloseReport, closeVerifiedReport } from "../services/reportService.js";
import { correctivePermissions } from "../services/correctiveActionAccess.js";

const original = { reportFind: Report.find, reportById: Report.findById, auditById: ScheduledAudit.findById };
let report, filter;
beforeEach(() => {
  report = { _id: "report", scheduledAudit: "audit", findings: "Original", severity: "non_conformance",
    status: "open", workflowStatus: "coordinator_generated", actionTaken: "Protected action", save: async () => {} };
  Report.find = f => { filter = f; return { sort: async () => [report] }; };
  Report.findById = async () => report;
  ScheduledAudit.findById = async () => ({ _id: "audit", auditCoordinator: "Assigned Coordinator" });
});
afterEach(() => { Report.find = original.reportFind; Report.findById = original.reportById; ScheduledAudit.findById = original.auditById; });

for (const role of ["admin", "super_admin"]) {
  test(`${role} retains global report visibility without Coordinator impersonation`, async () => {
    assert.equal((await getReports({ role }))[0], report); assert.deepEqual(filter, {});
    // Editing/closure policy is expressly deferred, rather than silently relaxing ownership.
    await assert.rejects(updateReport("report", { findings: "Changed" }, { role, name: "Administrator" }), { statusCode: 403 });
    await assert.rejects(sendReportToPrakalpa("report", { role, name: "Assigned Coordinator" }), { statusCode: 403 });
    assert.equal(report.findings, "Original");
  });
}

test("assigned Coordinator retains description editing without changing corrective action or lifecycle", async () => {
  await updateReport("report", { findings: "Edited", severity: "open_for_improvement", actionTaken: "Attack", status: "closed", workflowStatus: "verified_closed" }, { role: "audit_coordinator", name: "Assigned Coordinator" });
  assert.equal(report.findings, "Edited"); assert.equal(report.actionTaken, "Protected action");
  assert.equal(report.status, "open"); assert.equal(report.workflowStatus, "coordinator_generated");
  assert.equal(report.workflowHistory.length, 1); assert.equal(report.mailSent, false);
});

test("unassigned Coordinators and operational roles cannot edit another report", async () => {
  for (const actor of [{ role: "audit_coordinator", name: "Other" }, { role: "auditor", name: "Assigned Coordinator" }, { role: "prakalpa_manager", name: "Assigned Coordinator" }]) {
    await assert.rejects(updateReport("report", { findings: "Attack" }, actor), { statusCode: 403 });
  }
});

test("closed and submitted-action reports retain lifecycle barriers", async () => {
  for (const workflowStatus of ["verified_closed", "action_submitted", "action_verified"]) {
    report.workflowStatus = workflowStatus;
    await assert.rejects(updateReport("report", { findings: "Attack" }, { role: "audit_coordinator", name: "Assigned Coordinator" }), { statusCode: 409 });
  }
});

test("assigned Lead Auditor verifies and assigned Coordinator closes", async () => {
  const coordinator = { role: "audit_coordinator", name: "Assigned Coordinator" };
  const lead = { _id: "lead", role: "auditor", name: "Assigned Lead" };
  const auditor = { ...lead, _id: "other" };
  ScheduledAudit.findById = async () => ({ prakalpa: "Maintenance", auditCoordinator: coordinator.name,
    leadAuditor: lead.name, leadAuditorId: lead._id });
  report.workflowStatus = "action_submitted";

  await assert.rejects(verifyAndCloseReport("report", {}, coordinator), { statusCode: 403 });
  await assert.rejects(verifyAndCloseReport("report", {}, auditor), { statusCode: 403 });
  await assert.rejects(closeVerifiedReport("report", coordinator), { statusCode: 409 });
  await verifyAndCloseReport("report", {}, lead);
  assert.equal(report.workflowStatus, "action_verified");
  assert.equal(report.status, "open");
  assert.equal(report.verifiedBy, lead.name);
  await assert.rejects(closeVerifiedReport("report", lead), { statusCode: 403 });
  await assert.rejects(closeVerifiedReport("report", { ...coordinator, name: "Other" }), { statusCode: 403 });
  await closeVerifiedReport("report", coordinator);
  assert.equal(report.status, "closed");
  assert.equal(report.closedBy, coordinator.name);
  assert.deepEqual(report.workflowHistory.map(entry => entry.action), ["action_verified", "verified_closed"]);
});

test("open findings verified under the older workflow require Lead Auditor confirmation", async () => {
  const coordinator = { role: "audit_coordinator", name: "Assigned Coordinator" };
  const lead = { role: "auditor", name: "Assigned Lead" };
  ScheduledAudit.findById = async () => ({ auditCoordinator: coordinator.name, leadAuditor: lead.name });
  report.workflowStatus = "action_verified";
  report.verifiedAt = new Date();
  report.verifiedBy = coordinator.name;
  await assert.rejects(closeVerifiedReport("report", coordinator), { statusCode: 409 });
  await verifyAndCloseReport("report", {}, lead);
  await closeVerifiedReport("report", coordinator);
  assert.equal(report.status, "closed");
});

test("assigned Auditee is restricted to released findings in their location, sublocation and areas", () => {
  const audit = { prakalpa: "P", location: "Bengaluru", sublocation: "North" };
  const areas = new Map([[JSON.stringify(["P", "Bengaluru", "north"]), { areas: new Set(["it"]) }]]);
  const auditee = { name: "Auditee", role: "auditor" };
  const released = { status: "open", workflowStatus: "sent_to_prakalpa", auditAreas: ["IT"] };
  assert.equal(correctivePermissions(released, audit, auditee, [], areas).submit, true);
  assert.equal(correctivePermissions(released, { ...audit, sublocation: "South" }, auditee, [], areas).submit, false);
  assert.equal(correctivePermissions({ ...released, auditAreas: ["IT", "Transport"] }, audit, auditee, [], areas).submit, false);
  assert.equal(correctivePermissions({ ...released, workflowStatus: "coordinator_generated" }, audit, auditee, [], areas).submit, false);
  assert.equal(correctivePermissions(released, audit, { role: "prakalpa_manager" }, ["P"], new Map()).submit, true);
});
