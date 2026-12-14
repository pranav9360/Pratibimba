import PDFDocument from "pdfkit";
import { fileURLToPath } from "node:url";

const asset = name => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
const ink = "#19293a";
const navy = "#213e63";
const muted = "#4c5f74";
const border = "#ccd7e3";
const tint = "#edf2f8";
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
});
const display = value => String(value ?? "").trim() || "—";
const list = value => Array.isArray(value) ? value.filter(Boolean).join(", ") : value;
const dateLabel = (value, includeTime = false) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return display(value);
  const day = dateFormat.format(date);
  return includeTime ? `${day}, ${timeFormat.format(date).toLowerCase()}` : day;
};

export const reportClassification = severity =>
  severity === "non_conformance" ? "Non-Conformance" : "Opportunity for Improvement";

export function buildReportDocument(report) {
  const id = display(report.iqrNumber || report.iarNumber);
  const doc = new PDFDocument({
    size: "A4", margins: { top: 100, bottom: 62, left: 48, right: 48 },
    bufferPages: true, info: { Title: `Internal Quality Audit Report - ${id}`, Author: "Pratibimba" },
  });
  doc.registerFont("ReportText", asset("PratibimbaReportText.ttf"));

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.page.margins.top;
  const bottom = doc.page.height - doc.page.margins.bottom;
  const inset = 10;
  const innerWidth = width - inset * 2;
  const lineOptions = { lineGap: 2 };
  let pageIndex = 0;

  function paintHeader() {
    doc.image(asset("pratibimba-report.png"), left, 31, { fit: [82, 49] });
    doc.image(asset("rashtrotthana-report.png"), left + width - 152, 35, { fit: [152, 44], align: "right" });
    doc.lineWidth(2).strokeColor(navy).moveTo(left, 87).lineTo(left + width, 87).stroke();
    doc.x = left + inset;
    doc.y = top;
  }

  paintHeader();
  doc.on("pageAdded", () => {
    pageIndex += 1;
    paintHeader();
  });

  doc.font("Helvetica-Bold").fontSize(23).fillColor(ink)
    .text("Internal Quality Audit Report", left, top, { width });

  const status = display(report.status);
  const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
  const classification = reportClassification(report.severity);
  const badges = [
    [id, tint, navy],
    [`IQA ${display(report.iqaNumber)}`, tint, navy],
    [statusLabel, report.status === "closed" ? "#e6f3eb" : "#fff0d6",
      report.status === "closed" ? "#20563a" : "#714600"],
    [report.severity === "non_conformance" ? classification : `${classification} (OFI)`,
      report.severity === "non_conformance" ? "#fce9e8" : "#fff0d6",
      report.severity === "non_conformance" ? "#8c2824" : "#714600"],
  ];
  let badgeX = left;
  let badgeY = doc.y + 8;
  for (const [label, background, color] of badges) {
    doc.font("ReportText").fontSize(9);
    const badgeWidth = Math.min(width, Math.ceil(doc.widthOfString(label)) + 16);
    const badgeHeight = Math.ceil(doc.heightOfString(label, { width: badgeWidth - 12 })) + 8;
    if (badgeX + badgeWidth > left + width) {
      badgeX = left;
      badgeY = doc.y + 6;
    }
    doc.roundedRect(badgeX, badgeY, badgeWidth, badgeHeight, 4).fill(background);
    doc.fillColor(color).text(label, badgeX + 8, badgeY + 4, { width: badgeWidth - 12 });
    doc.y = badgeY + badgeHeight;
    badgeX += badgeWidth + 6;
  }
  doc.y += 13;

  const boxes = [];
  function section(title, writeContent) {
    if (doc.y + 58 > bottom) doc.addPage();
    const startPage = pageIndex;
    const startY = doc.y;
    doc.rect(left, startY, width, 24).fill(tint);
    doc.font("Helvetica-Bold").fontSize(11).fillColor(navy).text(title, left + inset, startY + 6, { width: innerWidth });
    doc.y = startY + 33;
    writeContent();
    const endY = Math.min(doc.y + 5, bottom);
    boxes.push({ startPage, startY, endPage: pageIndex, endY });
    doc.y = endY + 11;
  }

  function writeText(value, x, y, textWidth) {
    doc.font("ReportText").fontSize(10).fillColor(ink)
      .text(display(value), x, y, { ...lineOptions, width: textWidth });
  }

  function field(label, value, x = left + inset, textWidth = innerWidth, y = doc.y) {
    if (y + 28 > bottom) {
      doc.addPage();
      y = doc.y;
    }
    doc.font("Helvetica").fontSize(8.5).fillColor(muted)
      .text(label, x, y, { width: textWidth });
    writeText(value, x, doc.y + 1, textWidth);
    doc.y += 5;
  }

  function pair(first, second) {
    const gap = 16;
    const cell = (innerWidth - gap) / 2;
    doc.font("ReportText").fontSize(10);
    const height = 19 + Math.max(...[first, second].map(([, value]) =>
      doc.heightOfString(display(value), { ...lineOptions, width: cell })));
    // Very long legacy values use full-width flow so a page break cannot split a row across columns.
    if (height > bottom - top - 15) {
      field(...first);
      field(...second);
      return;
    }
    if (doc.y + height >= bottom) doc.addPage();
    const y = doc.y;
    field(...first, left + inset, cell, y);
    const afterFirst = doc.y;
    field(...second, left + inset + cell + gap, cell, y);
    doc.y = Math.max(afterFirst, doc.y);
  }

  section("Audit details", () => {
    pair(["Prakalpa", report.prakalpa],
      ["Location", [report.location, report.sublocation].filter(Boolean).join(" / ")]);
    pair(["Audit coordinator", report.auditCoordinator], ["Auditors", list(report.auditors)]);
    pair(["Prakalpa Pramukh", report.prakalphaPramukh], ["Audit purpose", report.purpose]);
    pair(["Visit date", dateLabel(report.visitDate)], ["Visit time", report.visitTime]);
    field("Report created on", dateLabel(report.reportCreatedOn, true));
    if (report.correctiveActionDueOn) field("Corrective action due", dateLabel(report.correctiveActionDueOn));
    field("Audit area", list(report.auditAreas));
  });

  section("Audit finding", () => writeText(report.findings, left + inset, doc.y, innerWidth));

  section("Action and closure", () => {
    field("Action taken", report.actionTaken);
    field("Completion remarks", report.completionRemarks);
    pair(["Report closed on", dateLabel(report.closedAt, true)], ["Closed by", report.closedBy]);
  });

  if (Array.isArray(report.proofFiles) && report.proofFiles.length) {
    section("Evidence attachments", () => {
      writeText("Access the original files through the finding in Pratibimba.", left + inset, doc.y, innerWidth);
      doc.y += 5;
      report.proofFiles.forEach((file, index) => field(`Evidence ${index + 1}`, file));
    });
  }

  const { count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index += 1) {
    doc.switchToPage(index);
    for (const box of boxes.filter(item => index >= item.startPage && index <= item.endPage)) {
      const from = index === box.startPage ? box.startY : top - 4;
      const to = index === box.endPage ? box.endY : bottom;
      doc.lineWidth(0.6).strokeColor(border).rect(left, from, width, to - from).stroke();
    }
    const footerY = doc.page.height - 46;
    doc.lineWidth(0.6).strokeColor(border).moveTo(left, footerY).lineTo(left + width, footerY).stroke();
    const savedMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 25;
    doc.font("ReportText").fontSize(8).fillColor(muted)
      .text("Pratibimba · Internal Quality Audit", left, footerY + 6, { lineBreak: false });
    const footer = `${id} · Page ${index + 1} of ${count}`;
    doc.text(footer, left + width - doc.widthOfString(footer), footerY + 6, { lineBreak: false });
    doc.page.margins.bottom = savedMargin;
  }
  return doc;
}
