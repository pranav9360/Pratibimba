import PDFDocument from "pdfkit";
import { fileURLToPath } from "node:url";

const title = "Internal Quality Audit Summary Report";
const navy = "#213e63";
const ink = "#19293a";
const muted = "#4c5f74";
const border = "#ccd7e3";
const tint = "#edf2f8";
const amber = "#714600";
const indiaDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});

const asset = name => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
const value = input => String(input ?? "").trim();
function dateLabel(input) {
  if (!input) return "";
  const date = new Date(input);
  return Number.isNaN(date.getTime()) ? "" : indiaDate.format(date);
}

const indiaCalendar = new Intl.DateTimeFormat("en-IN", {
  year: "numeric", month: "numeric", day: "numeric", timeZone: "Asia/Kolkata",
});

const calendarDay = input => {
  if (!input) return NaN;
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return NaN;
  const parts = Object.fromEntries(indiaCalendar.formatToParts(date).map(({ type, value }) => [type, value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86400000;
};

function findingStatus(report, today) {
  if (report.status === "closed") {
    return { label: "Closed", background: "#dcfce7", color: "#166534" };
  }
  if (report.status === "open") {
    const due = calendarDay(report.correctiveActionDueOn);
    return Number.isFinite(due) && today > due
      ? { label: "Open · Overdue", background: "#fee2e2", color: "#991b1b" }
      : { label: "Open", background: "#fef3c7", color: "#854d0e" };
  }
  return { label: value(report.status) || "Status unavailable", background: tint, color: navy };
}

export function buildIqaSummaryPdf(reports) {
  const today = calendarDay(new Date());
  const first = reports[0];
  const dates = reports.map(report => dateLabel(report.reportCreatedOn));
  const sharedDate = dates[0] && dates.every(date => date === dates[0]) ? dates[0] : "";
  const ncCount = reports.filter(report => report.severity === "non_conformance").length;
  const openCount = reports.filter(report => report.status === "open").length;
  const closedCount = reports.filter(report => report.status === "closed").length;
  const areaList = [...new Set(reports.flatMap(report =>
    (report.auditAreas || []).map(area => value(area).split(/\s+-\s+|:\s+/u)[0]).filter(Boolean)
  ))];
  const auditors = [...new Set(reports.flatMap(report => report.auditors || []).map(value).filter(Boolean))];

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 83, bottom: 57, left: 45, right: 45 },
    bufferPages: true,
    info: { Title: `${title} - ${first.iqaNumber}`, Author: "Pratibimba" },
  });
  doc.registerFont("ReportText", asset("PratibimbaReportText.ttf"));
  const { left, top } = doc.page.margins;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom;
  let page = 0;

  function header() {
    doc.image(asset("pratibimba-report.png"), left, 29, { fit: [65, 35] });
    doc.image(asset("rashtrotthana-report.png"), left + width - 135, 30, { fit: [135, 34], align: "right" });
    doc.lineWidth(1.8).strokeColor(navy).moveTo(left, 72).lineTo(left + width, 72).stroke();
    doc.x = left;
    doc.y = top;
  }
  header();
  doc.on("pageAdded", () => {
    page += 1;
    header();
  });

  function body(text, x, y, textWidth, size = 10, color = ink) {
    doc.font("ReportText").fontSize(size).fillColor(color)
      .text(value(text) || "—", x, y, { width: textWidth, lineGap: 1 });
  }

  const boxes = [];
  function recordBox(startPage, startY) {
    boxes.push({ startPage, startY, endPage: page, endY: Math.min(doc.y + 5, bottom) });
    doc.y = Math.min(doc.y + 12, bottom);
  }
  function ensureSpace(height) {
    if (doc.y + height > bottom) doc.addPage();
  }

  doc.font("Helvetica-Bold").fontSize(22).fillColor(ink).text(title, left, doc.y, { width });
  body([first.iqaNumber, first.prakalpa].filter(Boolean).join(" · "), left, doc.y + 2, width, 11, navy);
  doc.y += 10;

  const detailPage = page;
  const detailY = doc.y;
  const details = [
    ["Location", [first.location, first.sublocation].filter(Boolean).join(" / ")],
    ["Audit areas", areaList.join(", ")],
    ["Visit date", dateLabel(first.visitDate)],
    ...(sharedDate ? [["Reports created on", sharedDate]] : []),
    ["Audit coordinator", first.auditCoordinator],
    ["Auditors", auditors.join(", ")],
    ["Prakalpa Pramukh", first.prakalphaPramukh],
  ];
  const cell = (width - 20) / 3;
  doc.y += 7;
  for (let i = 0; i < details.length; i += 3) {
    const group = details.slice(i, i + 3);
    const y = doc.y;
    doc.font("ReportText").fontSize(9.5);
    const rowHeight = 18 + Math.max(...group.map(([, text]) =>
      doc.heightOfString(value(text) || "—", { width: cell - 8, lineGap: 1 })));
    const stacked = rowHeight > bottom - top - 15;
    if (!stacked) ensureSpace(rowHeight);
    const rowY = stacked ? y : doc.y;
    let nextY = rowY;
    for (const [column, [label, text]] of group.entries()) {
      const x = left + 10 + (stacked ? 0 : column * cell);
      if (stacked) ensureSpace(29);
      doc.font("Helvetica").fontSize(8).fillColor(muted)
        .text(label, x, stacked ? doc.y : rowY, { width: cell - 8 });
      body(text, x, doc.y + 1, stacked ? width - 20 : cell - 8, 9.5);
      nextY = Math.max(nextY, doc.y + 5);
      if (stacked) doc.y = nextY;
    }
    doc.y = nextY;
  }
  recordBox(detailPage, detailY);

  ensureSpace(56);
  const metrics = [
    ["Total findings", reports.length, 86],
    ["Non-Conformances", ncCount, 98],
    ["Opportunities for Improvement", reports.length - ncCount, 166],
    ["Open", openCount, 62],
    ["Closed", closedCount, 62],
  ];
  const metricsY = doc.y;
  let metricsX = left;
  for (const [label, count, columnWidth] of metrics) {
    doc.roundedRect(metricsX, metricsY, columnWidth, 37, 4).fill(label === "Open" ? "#fff0d6" : tint);
    doc.font("Helvetica-Bold").fontSize(13).fillColor(label === "Open" ? amber : navy)
      .text(String(count), metricsX + 7, metricsY + 5, { width: columnWidth - 14 });
    doc.font("Helvetica").fontSize(8).text(label, metricsX + 7, metricsY + 21, { width: columnWidth - 14 });
    metricsX += columnWidth + 5;
  }
  doc.y = metricsY + 43;
  body("Days open are measured from each IAR’s report creation date.", left, doc.y, width, 8, muted);
  doc.y += 8;
  ensureSpace(95);
  doc.font("Helvetica-Bold").fontSize(12).fillColor(navy).text("Audit findings", left, doc.y, { width });
  doc.y += 5;

  for (const [index, report] of reports.entries()) {
    const severity = report.severity === "non_conformance" ? "Non-Conformance" : "Opportunity for Improvement";
    const status = findingStatus(report, today);
    const heading = [
      report.iqrNumber || report.iarNumber,
      severity,
      ...(!sharedDate ? [dates[index] ? `Created on ${dates[index]}` : "Creation date unavailable"] : []),
    ].filter(Boolean).join(" · ");
    const badgeWidth = 97;
    const headingWidth = width - 20 - badgeWidth - 8;
    doc.font("ReportText").fontSize(9);
    const headingHeight = Math.max(25, doc.heightOfString(heading, { width: headingWidth, lineGap: 1 }) + 9);
    const areas = (report.auditAreas || []).join(", ");
    const followUp = [
      ["Corrective action due", dateLabel(report.correctiveActionDueOn)],
      ["Action taken", report.actionTaken],
      ["Completion remarks", report.completionRemarks],
      ["Closed on", dateLabel(report.closedAt || report.reportClosedOn)],
      ["Closed by", report.closedBy],
    ].filter(([, text]) => value(text));
    const measure = (text, size) => doc.font("ReportText").fontSize(size)
      .heightOfString(value(text) || "—", { width: width - 20, lineGap: 1 });
    const cardHeight = headingHeight + 12 + measure(areas, 9) + measure(report.findings, 10)
      + followUp.reduce((height, [label, text]) => height + measure(`${label}: ${text}`, 9) + 3, 0);
    ensureSpace(cardHeight <= bottom - top ? cardHeight : headingHeight + 43);
    const startPage = page;
    const startY = doc.y;
    doc.rect(left, startY, width, headingHeight).fill(tint);
    body(heading, left + 10, startY + 4, headingWidth, 9, navy);
    const badgeX = left + width - 10 - badgeWidth;
    doc.roundedRect(badgeX, startY + 4, badgeWidth, 17, 4).fill(status.background);
    doc.font("Helvetica-Bold").fontSize(8).fillColor(status.color)
      .text(status.label, badgeX + 3, startY + 8, { width: badgeWidth - 6, align: "center", ellipsis: true });
    body(areas, left + 10, startY + headingHeight + 4, width - 20, 9, navy);
    body(report.findings, left + 10, doc.y + 3, width - 20);

    for (const [label, text] of followUp) {
      ensureSpace(29);
      body(`${label}: ${text}`, left + 10, doc.y + 3, width - 20, 9, muted);
    }
    recordBox(startPage, startY);
  }

  const { count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index += 1) {
    doc.switchToPage(index);
    for (const box of boxes.filter(item => index >= item.startPage && index <= item.endPage)) {
      const from = index === box.startPage ? box.startY : top - 4;
      const to = index === box.endPage ? box.endY : bottom;
      doc.lineWidth(0.6).strokeColor(border).rect(left, from, width, to - from).stroke();
    }
    const footer = `${first.iqaNumber} · Page ${index + 1} of ${count}`;
    const footerY = doc.page.height - 43;
    doc.lineWidth(0.6).strokeColor(border).moveTo(left, footerY).lineTo(left + width, footerY).stroke();
    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 26;
    doc.font("ReportText").fontSize(8).fillColor(muted)
      .text("Pratibimba · Internal Quality Audit", left, footerY + 6, { lineBreak: false });
    doc.text(footer, left + width - doc.widthOfString(footer), footerY + 6, { lineBreak: false });
    doc.page.margins.bottom = margin;
  }
  return doc;
}
