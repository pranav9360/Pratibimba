import { createHash } from "node:crypto";
import AuditNotification from "../models/AuditNotification.js";
import Receipt from "../models/AuditNotificationReceipt.js";
import Settings from "../models/AuditNotificationSettings.js";
import { defaults, events } from "./auditNotificationPolicy.js";

export async function getNotificationSettings() {
  return { ...defaults, ...await Settings.findById("audit").lean() };
}

export function notificationEnabled(settings, event) {
  return settings.enabled && !settings.disabledEvents.includes(event);
}

export async function queueNotification(event, key, recipients, message, settings) {
  if (!notificationEnabled(settings, event)) return [];
  const distinct = new Map();
  for (const user of recipients) {
    const email = user?.email?.trim().toLowerCase();
    distinct.set(email || "missing:" + (user?.name || "recipient"), {
      email, name: user?.name || "",
    });
  }
  const title = events[event];
  const effectiveMessage = {
    ...message, title,
    body: settings.templates?.[event] || message.body,
  };
  const jobs = [];
  for (const [identity, { email, name }] of distinct) {
    const id = createHash("sha256").update(JSON.stringify([event, key, identity])).digest("hex");
    const data = {
      _id: id, event, reference: message.reference, recipient: email, name,
      status: email ? "queued" : "missing", message: effectiveMessage,
    };
    try {
      const job = await AuditNotification.findOneAndUpdate(
        { _id: id }, { $setOnInsert: data }, { upsert: true, new: true },
      ).lean();
      jobs.push({ id: job._id, status: job.status });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const job = await AuditNotification.findById(id).lean();
      if (job) jobs.push({ id: job._id, status: job.status });
    }
  }
  return jobs;
}

export function deliveryCounts(states) {
  return {
    queued: states.filter(state => state === "queued" || state === "sending").length,
    sent: states.filter(state => state === "sent").length,
    failed: states.filter(state => state === "failed" || state === "missing" || state === "skipped").length,
  };
}

// Email configuration or delivery errors must never turn a saved audit action into a failed response.
export async function notificationFeedback(res, work) {
  try {
    const settings = await getNotificationSettings();
    if (!settings.enabled) return;
    const jobs = await work(settings);
    const result = deliveryCounts(jobs.map(job => job.status));
    if (result.queued && res.req?.user?._id) {
      try {
        const receipt = await Receipt.create({
          actor: res.req.user._id, jobs: [...new Set(jobs.map(job => job.id))],
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        });
        result.receipt = String(receipt._id);
      } catch (error) {
        console.error("Notification receipt could not be created", error.name);
      }
    }
    if (result.queued || result.sent || result.failed) {
      res.set("X-Pratibimba-Notification", JSON.stringify(result));
    }
  } catch (error) {
    console.error("Audit notification could not be queued", error.name);
    res.set("X-Pratibimba-Notification", JSON.stringify({ queued: 0, sent: 0, failed: 1 }));
  }
}
