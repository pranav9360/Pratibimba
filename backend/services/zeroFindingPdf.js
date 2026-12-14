import PDFDocument from "pdfkit";

export function buildAllClearPdf(audit, declaration) {
  const doc = new PDFDocument({ margin: 54 });
  doc.fontSize(18).text('Internal Quality Audit - No Negative Findings', { align: 'center' });
  doc.moveDown().fontSize(11);
  for (const [label, value] of [
    ['IQA Number', audit.iqaNumber], ['Prakalpa', audit.prakalpa],
    ['Location', audit.location], ['Lead Auditor', audit.leadAuditor],
    ['Audit Coordinator', audit.auditCoordinator], ['Audit Status', audit.status],
    ['NC Count', '0'], ['OFI Count', '0'],
    ['Approved At', declaration.approvedAt?.toISOString?.() || ''],
  ]) doc.text(`${label}: ${String(value ?? '')}`);
  doc.moveDown().fontSize(13).text('Lead Auditor Declaration');
  doc.fontSize(11).text(declaration.remark);
  if (declaration.coordinatorRemark) {
    doc.moveDown().fontSize(13).text('Coordinator Remark');
    doc.fontSize(11).text(declaration.coordinatorRemark);
  }
  doc.moveDown().fontSize(9).text('Audit-level closure summary. No NC/OFI finding or IQR has been fabricated.');
  return doc;
}
