import test from "node:test";
import assert from "node:assert/strict";
import { defaults, indiaDay, renderNotification, setReportDeadline } from "../services/auditNotificationPolicy.js";
import { deliveryCounts, queueNotification } from "../services/auditNotificationQueue.js";
import AuditNotification from "../models/AuditNotification.js";

test("closure deadlines and reminder dates use India calendar days and preserve original dates", () => {
  const release = new Date("2027-01-31T20:00:00Z");
  const nc = { severity: "non_conformance" };
  const ofi = { severity: "open_for_improvement" };
  assert.equal(indiaDay(release), "2027-02-01");
  setReportDeadline(nc, release, defaults);
  setReportDeadline(ofi, release, defaults);
  assert.deepEqual([nc.correctiveActionDueOn, nc.correctiveActionReminderOn], ["2027-03-03", "2027-02-22"]);
  assert.deepEqual([ofi.correctiveActionDueOn, ofi.correctiveActionReminderOn], ["2027-04-02", "2027-03-24"]);
  setReportDeadline(nc, release, { ...defaults, ncDays: 15 });
  assert.equal(nc.correctiveActionDueOn, "2027-03-03");
  const newNc = { severity: "non_conformance" };
  setReportDeadline(newNc, release, { ...defaults, ncDays: 7 });
  assert.equal(newNc.correctiveActionReminderOn, "2027-02-01");
});

test("notification templates greet with Namaste, escape content and list PDF filenames", () => {
  const mail = renderNotification({
    name: "A & B", title: "Corrective action required", body: "<tag>",
    lines: ["ಪ್ರಕ್ರಿಯೆ"], filenames: ["IAR-123.pdf"], link: "https://example.test/open-reports", button: "View report",
  });
  assert.match(mail.html, /Namaste A &amp; B,/);
  assert.match(mail.html, /&lt;tag&gt;/);
  assert.doesNotMatch(mail.html, /<tag>/);
  assert.match(mail.text, /ಪ್ರಕ್ರಿಯೆ/);
  assert.match(mail.text, /IAR-123\.pdf/);
});

test("queue deduplicates dual-role recipients and replays and records missing contacts", async () => {
  const original = AuditNotification.findOneAndUpdate;
  const rows = new Map();
  AuditNotification.findOneAndUpdate = (query, update) => ({
    lean: async () => {
      if (!rows.has(query._id)) rows.set(query._id, update.$setOnInsert);
      return rows.get(query._id);
    },
  });
  try {
    const recipients = [{ name: "Auditor", email: "Test@example.test" },
      { name: "Coordinator", email: "test@example.test" }, { name: "Safety Auditee" }];
    const message = { reference: "IQAN123", body: "Prepare for audit." };
    const settings = { ...defaults, enabled: true };
    assert.deepEqual(await queueNotification("scheduled", "audit1", recipients, message, defaults), []);
    const first = await queueNotification("scheduled", "audit1", recipients, message, settings);
    assert.equal(rows.size, 2);
    assert.deepEqual(deliveryCounts(first.map(job => job.status)), { queued: 1, sent: 0, failed: 1 });
    rows.get(first[0].id).status = "sent";
    const replay = await queueNotification("scheduled", "audit1", recipients, message, settings);
    assert.equal(rows.size, 2);
    assert.deepEqual(deliveryCounts(replay.map(job => job.status)), { queued: 0, sent: 1, failed: 1 });
  } finally { AuditNotification.findOneAndUpdate = original; }
});
