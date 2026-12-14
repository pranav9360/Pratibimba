import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import AuditNotification from "../models/AuditNotification.js";
import Report from "../models/Report.js";
import ScheduledAudit from "../models/ScheduledAudit.js";
import ZeroFindingDeclaration from "../models/ZeroFindingDeclaration.js";
import User from "../models/User.js";
import { buildIqaSummaryPdf } from "./iqaSummaryPdf.js";
import { generateReportPDFBuffer } from "./reportService.js";
import { buildAllClearPdf } from "./zeroFindingPdf.js";
import { sendMail } from "./emailService.js";
import { getNotificationSettings, notificationEnabled } from "./auditNotificationQueue.js";
import { indiaDay, renderNotification } from "./auditNotificationPolicy.js";
import { canDeliverReport, queueTimedNotifications } from "./auditNotifications.js";

function toBuffer(pdf) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    pdf.on("data", chunk => chunks.push(chunk));
    pdf.once("end", () => resolve(Buffer.concat(chunks)));
    pdf.once("error", reject);
    pdf.end();
  });
}

const logo = { filename: "pratibimba-report.png", path: fileURLToPath(
  new URL("../assets/pratibimba-report.png", import.meta.url)), cid: "pratibimba-logo" };

const filePart = value => String(value || "audit").replace(/[^a-zA-Z0-9_-]/g, "-");

async function attachmentsFor(job) {
  const { pdf } = job.message;
  if (!pdf) return [];
  if (pdf.kind === "allClear") {
    const [audit, declaration] = await Promise.all([
      ScheduledAudit.findById(pdf.ids[0]).lean(),
      ZeroFindingDeclaration.findOne({ scheduledAudit: pdf.ids[0], status: "approved" }).lean(),
    ]);
    if (!audit || !declaration || audit.status !== "completed") throw new Error("All Clear summary unavailable.");
    if (!await canDeliverReport(job.event, audit, null, job.recipient)) throw new Error("Recipient assignment changed.");
    return [{ filename: filePart(audit.iqaNumber) + "-IQA-Summary.pdf", content: await toBuffer(buildAllClearPdf(audit, declaration)) }];
  }
  const reports = await Report.find({ _id: { $in: pdf.ids }, sentToPrakalpaAt: { $ne: null } })
    .sort({ iqrNumber: 1 }).lean();
  if (!reports.length || reports.length !== pdf.ids.length) throw new Error("Released reports unavailable.");
  const audit = await ScheduledAudit.findById(reports[0].scheduledAudit).lean();
  if (!audit || !await canDeliverReport(job.event, audit, reports[0], job.recipient)) throw new Error("Recipient assignment changed.");
  if (pdf.kind === "summary") {
    if (pdf.final && reports.some(report => report.status !== "closed")) throw new Error("Some reports are open.");
    const filename = filePart(reports[0].iqaNumber) + "-IQA-Summary" + (pdf.final ? "-Final" : "") + ".pdf";
    return [{ filename, content: await toBuffer(buildIqaSummaryPdf(reports)) }];
  }
  return Promise.all(reports.map(async report => {
    const generated = await generateReportPDFBuffer(String(report._id));
    return { filename: filePart(report.iqrNumber) + ".pdf", content: generated.buffer };
  }));
}

function linkFor(path) {
  try {
    const base = new URL(process.env.FRONTEND_URL || process.env.ALLOWED_ORIGIN);
    return ["http:", "https:"].includes(base.protocol) ? new URL(path, base.origin).href : "";
  } catch { return ""; }
}

async function deliver(job, settings) {
  if (!notificationEnabled(settings, job.event)) {
    await AuditNotification.updateOne({ _id: job._id }, { status: "skipped", error: "Event disabled before sending." });
    return;
  }
  if (job.message.reportId && ["overdue", "reminder"].includes(job.event) &&
      !await Report.exists({ _id: job.message.reportId, status: "open" })) {
    await AuditNotification.updateOne({ _id: job._id }, { status: "skipped", error: "Finding closed before sending." });
    return;
  }
  if (!await User.exists({ email: job.recipient, active: true })) {
    await AuditNotification.updateOne({ _id: job._id }, { status: "missing", error: "Recipient address is no longer active." });
    return;
  }
  let accepted = false;
  try {
    const attachments = await attachmentsFor(job);
    const { message } = job;
    const content = renderNotification({
      ...message, name: job.name, link: linkFor(message.path), filenames: attachments.map(file => file.filename),
      tone: job.event === "overdue" ? "overdue" : ["final", "allClear"].includes(job.event) ? "closed"
        : ["action", "reminder", "actionReturned", "reportReturned"].includes(job.event) ? "action" : "",
    });
    const testRecipient = process.env.AUDIT_NOTIFICATION_TEST_TO?.trim();
    const result = await sendMail({
      ...content, to: [testRecipient || job.recipient], attachments: [logo, ...attachments],
      subject: [(testRecipient ? "[TEST] " : "") + "[Pratibimba] " + message.title, message.reference, message.prakalpa].filter(Boolean).join(" — ").replace(/[\r\n]+/g, " "),
    });
    accepted = Boolean(result?.accepted?.length);
    if (!accepted) throw new Error("Mail server rejected the address.");
    await AuditNotification.updateOne({ _id: job._id }, { status: "sent", sentAt: new Date(), testRecipient, $unset: { error: "" } });
  } catch (error) {
    // Leave an ambiguous accepted send visible as Sending for operator reconciliation.
    if (accepted) throw error;
    await AuditNotification.updateOne({ _id: job._id }, { status: "failed",
      error: "Email or attachment could not be sent (" + (error.code || error.name || "Error") + ")." });
  }
}

let busy = false;
let lastTimedRun = "";
export function startAuditNotificationWorker() {
  const tick = async () => {
    if (busy || mongoose.connection.readyState !== 1) return;
    busy = true;
    try {
      const settings = await getNotificationSettings();
      if (!settings.enabled) return;
      const today = indiaDay();
      if (today !== lastTimedRun) {
        try {
          await queueTimedNotifications(settings);
          lastTimedRun = today;
        } catch (error) { console.error("Audit reminder scan failed", error.name); }
      }
      for (let count = 0; count < 25; count += 1) {
        const job = await AuditNotification.findOneAndUpdate({ status: "queued" },
          { $set: { status: "sending" } }, { sort: { createdAt: 1 }, new: true }).lean();
        if (!job) break;
        try { await deliver(job, settings); }
        catch (error) { console.error("Audit notification delivery could not be recorded", error.name); }
      }
    } catch (error) {
      console.error("Audit notification worker failed", error.name);
    } finally { busy = false; }
  };
  setInterval(() => void tick(), 15_000).unref();
}
