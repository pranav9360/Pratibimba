const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});

export function indiaDay(value = new Date()) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join("-");
}

export function shiftDay(day, days) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const defaults = { enabled: false, ncDays: 30, ofiDays: 60, reminderDays: 9, disabledEvents: [], templates: {} };

export const events = {
  scope: "Annual audit scope published",
  smeRequest: "Please confirm audit availability",
  smeResponse: "SME availability response received",
  lead: "Lead Auditor assignment updated",
  plan: "Quarterly audit plan updated",
  quarter: "Quarterly audit readiness",
  scheduled: "Audit scheduled",
  rescheduled: "Audit schedule updated",
  cancelled: "Audit cancelled",
  submitted: "Audit reports ready for verification",
  reportReturned: "Audit report revision required",
  released: "Audit findings issued",
  action: "Corrective action required",
  actionSubmitted: "Corrective action ready for verification",
  actionReturned: "Corrective action revision required",
  actionVerified: "Finding ready for closure",
  reminder: "Corrective action due soon",
  overdue: "Audit finding overdue",
  final: "Audit findings closed",
  allClear: "Audit completed with zero findings",
};

const escape = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export function renderNotification({ name, title, body, lines, link, button, filenames, tone }) {
  const color = ({ action: "#92400e", overdue: "#991b1b", closed: "#166534" })[tone] || "#233861";
  const greeting = "Namaste " + (name || "team") + ",";
  const rows = lines.map(line => "<li style=\"padding:4px 0\">" + escape(line) + "</li>").join("");
  const attachments = filenames.length ? "Attachments\n" + filenames.join("\n") : "";
  const text = [greeting, body, lines.join("\n"), link && button + ": " + link, attachments,
    "For audit-related questions, contact your Audit Coordinator."].filter(Boolean).join("\n\n");
  const html = '<div style="max-width:640px;margin:auto;font:15px/1.55 Arial,sans-serif;color:#172033;background:#fff;border:1px solid #dbe2ee">'
    + '<div style="border-top:5px solid #39456f;padding:18px 24px;color:#233861;font-weight:bold"><img src="cid:pratibimba-logo" alt="" width="42" style="vertical-align:middle;margin-right:9px">Pratibimba | Internal Quality Audit</div>'
    + '<div style="padding:0 24px 24px"><h1 style="font-size:22px;color:' + color + '">' + escape(title) + '</h1>'
    + '<p>' + escape(greeting) + '</p><p style="white-space:pre-line">' + escape(body) + '</p>'
    + (rows ? '<ul style="background:#f5f7fa;padding:12px 12px 12px 30px">' + rows + '</ul>' : "")
    + (link ? '<p><a style="display:inline-block;background:#39456f;color:#fff;padding:9px 14px;border-radius:5px" href="' + escape(link) + '">' + escape(button) + '</a></p>' : "")
    + (attachments ? '<p style="white-space:pre-line">' + escape(attachments) + '</p>' : "")
    + '<p style="color:#46536b;font-size:13px">For audit-related questions, contact your Audit Coordinator.</p></div></div>';
  return { text, html };
}

export function setReportDeadline(report, releasedAt, settings) {
  if (report.correctiveActionDueOn) return;
  const duration = report.severity === "non_conformance" ? settings.ncDays : settings.ofiDays;
  const day = indiaDay(releasedAt);
  report.correctiveActionDueOn = shiftDay(day, duration);
  report.correctiveActionReminderOn = shiftDay(day, Math.max(0, duration - settings.reminderDays));
}
