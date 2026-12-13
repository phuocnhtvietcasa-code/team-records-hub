import { utils, writeFile } from "xlsx";
import { formatVND } from "./finance";
import { ROBOTO_REGULAR_B64 } from "@/assets/roboto-regular-base64";
import { ROBOTO_BOLD_B64 } from "@/assets/roboto-bold-base64";

export type ExportFormat = "pdf" | "xlsx";

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type PdfDoc = import("jspdf").jsPDF;
type PdfColor = [number, number, number];

const PDF = {
  pageWidth: 210,
  pageHeight: 297,
  margin: 12,
  contentWidth: 186,
  ink: [30, 41, 59] as PdfColor,
  slate: [71, 85, 105] as PdfColor,
  muted: [100, 116, 139] as PdfColor,
  faint: [148, 163, 184] as PdfColor,
  line: [226, 232, 240] as PdfColor,
  paper: [248, 250, 252] as PdfColor,
  orange: [194, 65, 12] as PdfColor,
  green: [21, 128, 61] as PdfColor,
  amber: [180, 83, 9] as PdfColor,
  red: [185, 28, 28] as PdfColor,
};

function setTextColor(doc: PdfDoc, color: PdfColor) {
  doc.setTextColor(...color);
}

function fitText(doc: PdfDoc, text: string, maxWidth: number, baseSize: number, minSize = 5.2) {
  let size = baseSize;
  doc.setFontSize(size);
  while (size > minSize && doc.getTextWidth(text) > maxWidth) {
    size = Math.max(minSize, size - 0.25);
    doc.setFontSize(size);
  }
  return size;
}

function drawFittedText(
  doc: PdfDoc,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  align: "left" | "center" | "right" = "left",
  minSize = 5.2,
  singleLine = false,
) {
  fitText(doc, text, maxWidth, fontSize, minSize);
  if (!singleLine) {
    doc.text(text, x, y, { align, maxWidth });
    return;
  }

  let fitted = text;
  if (doc.getTextWidth(fitted) > maxWidth) {
    const characters = Array.from(text.trimEnd());
    while (characters.length > 0 && doc.getTextWidth(`${characters.join("")}…`) > maxWidth) {
      characters.pop();
    }
    fitted = `${characters.join("").trimEnd()}…`;
  }
  doc.text(fitted, x, y, { align });
}

function drawExecutiveHeader(
  doc: PdfDoc,
  title: string,
  scopeLabel: string,
  periodLabel: string,
  exportedAt: string,
) {
  doc.setFillColor(...PDF.orange);
  doc.rect(0, 0, PDF.pageWidth, 2.4, "F");

  doc.setFont("Roboto", "bold");
  setTextColor(doc, PDF.ink);
  doc.setFontSize(16);
  doc.text("VIETCASA", PDF.margin, 12.5);
  doc.setFontSize(9.3);
  doc.text(title, PDF.margin, 21.5, { maxWidth: 99 });

  const boxX = 120;
  const boxY = 5.5;
  const boxW = 78;
  const boxH = 22.5;
  doc.setFillColor(...PDF.paper);
  doc.setDrawColor(...PDF.line);
  doc.setLineWidth(0.35);
  doc.roundedRect(boxX, boxY, boxW, boxH, 2, 2, "FD");
  const metadata = [
    ["Phạm vi", scopeLabel],
    ["Kỳ báo cáo", periodLabel],
    ["Ngày giờ xuất", exportedAt],
  ] as const;
  metadata.forEach(([label, value], index) => {
    const rowY = 11.2 + index * 6.1;
    doc.setFont("Roboto", "normal");
    doc.setFontSize(6.6);
    setTextColor(doc, PDF.muted);
    doc.text(label, boxX + 3.2, rowY);
    doc.setFont("Roboto", "bold");
    setTextColor(doc, PDF.ink);
    drawFittedText(doc, value, boxX + boxW - 3.2, rowY, 48, 6.8, "right", 5.3);
  });

  doc.setDrawColor(...PDF.line);
  doc.setLineWidth(0.35);
  doc.line(PDF.margin, 31.5, PDF.pageWidth - PDF.margin, 31.5);
}

function drawFooterNote(doc: PdfDoc, pageNumber: number, note: string) {
  doc.setDrawColor(...PDF.line);
  doc.setLineWidth(0.3);
  doc.line(PDF.margin, 260, PDF.pageWidth - PDF.margin, 260);
  doc.setFont("Roboto", "normal");
  doc.setFontSize(6.2);
  setTextColor(doc, PDF.muted);
  doc.text(note, PDF.margin, 292, { maxWidth: 150 });
  doc.text(`Trang ${pageNumber}`, PDF.pageWidth - PDF.margin, 292, { align: "right" });
}

function drawSignatures(doc: PdfDoc, roles: string[]) {
  const gap = roles.length === 3 ? 6 : 12;
  const columnWidth = (PDF.contentWidth - gap * (roles.length - 1)) / roles.length;
  roles.forEach((role, index) => {
    const x = PDF.margin + index * (columnWidth + gap);
    const center = x + columnWidth / 2;
    doc.setFont("Roboto", "bold");
    doc.setFontSize(7.2);
    setTextColor(doc, PDF.ink);
    doc.text(role, center, 269, { align: "center", maxWidth: columnWidth });
    doc.setDrawColor(...PDF.faint);
    doc.setLineWidth(0.3);
    doc.line(x + 3, 282, x + columnWidth - 3, 282);
  });
}

interface KpiCard {
  label: string;
  value: string;
  note?: string;
  tone?: "primary" | "amber" | "red";
  badge?: { text: string; tone: "green" | "amber" | "red" | "neutral" };
}

function drawKpiCards(doc: PdfDoc, y: number, cards: KpiCard[]) {
  const gap = 3;
  const width = (PDF.contentWidth - gap * 3) / 4;
  const height = 36;
  cards.forEach((card, index) => {
    const x = PDF.margin + index * (width + gap);
    const primary = card.tone === "primary";
    const background = primary ? PDF.ink : card.tone === "amber" ? [255, 251, 235] as PdfColor : card.tone === "red" ? [254, 242, 242] as PdfColor : PDF.paper;
    const border = primary ? PDF.ink : card.tone === "amber" ? [253, 230, 138] as PdfColor : card.tone === "red" ? [254, 202, 202] as PdfColor : PDF.line;
    doc.setFillColor(...background);
    doc.setDrawColor(...border);
    doc.setLineWidth(0.4);
    doc.roundedRect(x, y, width, height, 2.3, 2.3, "FD");

    doc.setFont("Roboto", "bold");
    setTextColor(doc, primary ? [254, 215, 170] : card.tone === "amber" ? PDF.amber : card.tone === "red" ? PDF.red : PDF.muted);
    drawFittedText(doc, card.label, x + 3, y + 7, width - 6, 6.8, "left", 5.6);

    doc.setFont("Roboto", "bold");
    setTextColor(doc, primary ? [255, 255, 255] : card.tone === "amber" ? PDF.amber : card.tone === "red" ? PDF.red : PDF.ink);
    drawFittedText(doc, card.value, x + 3, y + 18, width - 6, primary ? 10.2 : 9.2, "left", 6.2);

    if (card.note) {
      doc.setFont("Roboto", "normal");
      setTextColor(doc, primary ? [203, 213, 225] : PDF.muted);
      drawFittedText(doc, card.note, x + 3, y + (card.badge ? 23.5 : 29), width - 6, 5.8, "left", 5.1);
    }
    if (card.badge) {
      const badgeColor = card.badge.tone === "green" ? [220, 252, 231] as PdfColor : card.badge.tone === "amber" ? [255, 237, 213] as PdfColor : card.badge.tone === "red" ? [254, 226, 226] as PdfColor : [226, 232, 240] as PdfColor;
      const badgeText = card.badge.tone === "green" ? [22, 101, 52] as PdfColor : card.badge.tone === "amber" ? [154, 52, 18] as PdfColor : card.badge.tone === "red" ? [153, 27, 27] as PdfColor : PDF.slate;
      const badgeY = y + 27;
      doc.setFillColor(...badgeColor);
      doc.roundedRect(x + 3, badgeY, width - 6, 6, 2, 2, "F");
      doc.setFont("Roboto", "bold");
      doc.setFontSize(5.8);
      setTextColor(doc, badgeText);
      doc.text(card.badge.text, x + width / 2, badgeY + 4.05, { align: "center", maxWidth: width - 10 });
    }
  });
  return y + height;
}

function chartFrame(doc: PdfDoc, x: number, y: number, width: number, height: number, title: string) {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...PDF.line);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, width, height, 2, 2, "FD");
  doc.setFont("Roboto", "bold");
  setTextColor(doc, PDF.ink);
  drawFittedText(doc, title, x + 3, y + 7, width - 6, 7.1, "left", 5.5);
}

function drawLegendItem(doc: PdfDoc, x: number, y: number, color: PdfColor, label: string, width: number) {
  doc.setFillColor(...color);
  doc.roundedRect(x, y - 2.1, 2.2, 2.2, 0.4, 0.4, "F");
  doc.setFont("Roboto", "normal");
  setTextColor(doc, PDF.slate);
  drawFittedText(doc, label, x + 3.3, y, width - 3.3, 5.7, "left", 4.8, true);
}

function drawStackedBar(doc: PdfDoc, x: number, y: number, width: number, height: number, values: number[], colors: PdfColor[]) {
  const safeValues = values.map((value) => Math.max(0, value));
  const total = safeValues.reduce((sum, value) => sum + value, 0);
  doc.setFillColor(...PDF.line);
  doc.roundedRect(x, y, width, height, height / 2, height / 2, "F");
  if (total <= 0) return;
  const segments = safeValues
    .map((value, index) => ({ value, color: colors[index] }))
    .filter((segment) => segment.value > 0);
  let cursor = x;
  let drawnWidth = 0;
  segments.forEach((segment, index) => {
    const segmentWidth = index === segments.length - 1 ? width - drawnWidth : width * segment.value / total;
    const radius = Math.min(height / 2, segmentWidth / 2);
    doc.setFillColor(...segment.color);
    if (segments.length === 1) {
      doc.roundedRect(cursor, y, segmentWidth, height, radius, radius, "F");
    } else if (index === 0) {
      doc.roundedRect(cursor, y, segmentWidth, height, radius, radius, "F");
      doc.rect(cursor + radius, y, Math.max(0, segmentWidth - radius), height, "F");
    } else if (index === segments.length - 1) {
      doc.roundedRect(cursor, y, segmentWidth, height, radius, radius, "F");
      doc.rect(cursor, y, Math.max(0, segmentWidth - radius), height, "F");
    } else {
      doc.rect(cursor, y, segmentWidth, height, "F");
    }
    cursor += segmentWidth;
    drawnWidth += segmentWidth;
  });
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, width, height, height / 2, height / 2, "S");
}

async function makePdf() {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  doc.setLanguage("vi-VN");
  doc.addFileToVFS("Roboto-Regular.ttf", ROBOTO_REGULAR_B64);
  doc.addFileToVFS("Roboto-Bold.ttf", ROBOTO_BOLD_B64);
  doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  doc.addFont("Roboto-Bold.ttf", "Roboto", "bold");
  return { doc, autoTable };
}

function percentLabel(value: number) {
  return `${value.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function drawSalesEmployeeChart(
  doc: PdfDoc,
  x: number,
  y: number,
  width: number,
  height: number,
  employees: SalesReportData["perEmp"],
) {
  chartFrame(doc, x, y, width, height, "Hiệu suất & Mục tiêu KPI theo Nhân viên");
  drawLegendItem(doc, x + 3, y + 14.2, PDF.ink, "DT thuần NV", 34);
  doc.setDrawColor(...PDF.orange);
  doc.setLineDashPattern([0.8, 0.8], 0);
  doc.line(x + 43, y + 11.6, x + 43, y + 14.6);
  doc.setLineDashPattern([], 0);
  doc.setFont("Roboto", "normal");
  doc.setFontSize(5.7);
  setTextColor(doc, PDF.slate);
  doc.text("Mục tiêu KPI", x + 46, y + 14.2);

  if (!employees.length) {
    doc.setFont("Roboto", "normal");
    doc.setFontSize(6.5);
    setTextColor(doc, PDF.muted);
    doc.text("Không có dữ liệu nhân viên trong kỳ.", x + 4, y + 28);
    return;
  }

  const rowsTop = y + 19;
  const rowHeight = Math.min(8.5, (height - 22) / employees.length);
  const plotX = x + 33;
  const plotWidth = width - 51;
  const maxValue = Math.max(1, ...employees.flatMap((employee) => [employee.sales, employee.target]));
  employees.forEach((employee, index) => {
    const rowY = rowsTop + index * rowHeight;
    const trackHeight = Math.max(1, Math.min(2.3, rowHeight * 0.5));
    const baselineY = rowY + rowHeight * 0.65;
    const trackY = baselineY - trackHeight * 0.78;
    doc.setFont("Roboto", "normal");
    setTextColor(doc, PDF.slate);
    drawFittedText(doc, employee.name, x + 3, baselineY, 27, 5.6, "left", 4.4, true);

    doc.setFillColor(...PDF.line);
    doc.roundedRect(plotX, trackY, plotWidth, trackHeight, trackHeight / 2, trackHeight / 2, "F");
    const barColor = employee.target > 0 && employee.pct >= 100 ? PDF.green : PDF.ink;
    const barWidth = Math.min(plotWidth, Math.max(0, employee.sales / maxValue * plotWidth));
    if (barWidth > 0) {
      doc.setFillColor(...barColor);
      doc.roundedRect(plotX, trackY, barWidth, trackHeight, trackHeight / 2, trackHeight / 2, "F");
    }
    if (employee.target > 0) {
      const markerX = plotX + Math.min(plotWidth, employee.target / maxValue * plotWidth);
      doc.setDrawColor(...PDF.orange);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([0.65, 0.55], 0);
      doc.line(markerX, rowY + 0.15, markerX, rowY + rowHeight - 0.15);
      doc.setLineDashPattern([], 0);
    }
    doc.setFont("Roboto", "bold");
    setTextColor(doc, employee.target > 0 && employee.pct >= 100 ? PDF.green : employee.target > 0 ? PDF.ink : PDF.muted);
    drawFittedText(doc, employee.target > 0 ? percentLabel(employee.pct) : "—", x + width - 3, baselineY, 15, 5.8, "right", 4.8, true);
  });
}

function drawSalesRevenueChart(
  doc: PdfDoc,
  x: number,
  y: number,
  width: number,
  height: number,
  employeeNet: number,
  directCompanyNet: number,
  companyNet: number,
  gross: number,
) {
  chartFrame(doc, x, y, width, height, "Cơ cấu Nguồn Doanh thu");
  const employeePart = Math.max(0, employeeNet);
  const directPart = Math.max(0, directCompanyNet);
  const companyPart = Math.max(0, companyNet);
  const remainingGross = Math.max(0, gross - companyNet);
  const companyComposition = employeePart + directPart;
  const grossComposition = companyPart + remainingGross;
  const employeePct = companyComposition > 0 ? employeePart / companyComposition * 100 : 0;
  const directPct = companyComposition > 0 ? directPart / companyComposition * 100 : 0;
  const companyPct = grossComposition > 0 ? companyPart / grossComposition * 100 : 0;
  const remainingPct = grossComposition > 0 ? remainingGross / grossComposition * 100 : 0;

  drawLegendItem(doc, x + 3, y + 16, PDF.ink, `Tổng DT thuần NV · ${percentLabel(employeePct)}`, width - 6);
  drawLegendItem(doc, x + 3, y + 22, PDF.orange, `DT thuần trực tiếp Công ty · ${percentLabel(directPct)}`, width - 6);
  drawStackedBar(doc, x + 4, y + 26, width - 8, 5, [employeePart, directPart], [PDF.ink, PDF.orange]);
  doc.setFont("Roboto", "normal");
  doc.setFontSize(5.5);
  setTextColor(doc, PDF.muted);
  doc.text("Cơ cấu trong DT thuần Công ty", x + 4, y + 36);

  drawLegendItem(doc, x + 3, y + 46, PDF.green, `DT thuần Công ty · ${percentLabel(companyPct)}`, width - 6);
  drawLegendItem(doc, x + 3, y + 52, PDF.faint, `Phần còn lại DT gốc · ${percentLabel(remainingPct)}`, width - 6);
  drawStackedBar(doc, x + 4, y + 56, width - 8, 5, [companyPart, remainingGross], [PDF.green, PDF.faint]);
  doc.setFont("Roboto", "normal");
  doc.setFontSize(5.5);
  setTextColor(doc, PDF.muted);
  doc.text("Cơ cấu trên tổng doanh số gốc", x + 4, y + 66);
}

interface EmployeeAging {
  name: string;
  fresh: number;
  soon: number;
  overdue: number;
  total: number;
}

function drawDebtEmployeeChart(
  doc: PdfDoc,
  x: number,
  y: number,
  width: number,
  height: number,
  employees: EmployeeAging[],
) {
  chartFrame(doc, x, y, width, height, "Cơ cấu Tuổi nợ theo Nhân viên");
  drawLegendItem(doc, x + 3, y + 14, [71, 85, 105], "Mới", 19);
  drawLegendItem(doc, x + 24, y + 14, [217, 119, 6], "Sắp đến hạn", 32);
  drawLegendItem(doc, x + 57, y + 14, [220, 38, 38], "Quá hạn", 26);
  if (!employees.length) {
    doc.setFont("Roboto", "normal");
    doc.setFontSize(6.5);
    setTextColor(doc, PDF.muted);
    doc.text("Không có dữ liệu công nợ theo nhân viên.", x + 4, y + 28);
    return;
  }

  const rowsTop = y + 19;
  const rowHeight = Math.min(8.5, (height - 22) / employees.length);
  const labelWidth = 27;
  const totalWidth = 19;
  const plotX = x + 3 + labelWidth;
  const plotWidth = width - labelWidth - totalWidth - 10;
  const maxTotal = Math.max(1, ...employees.map((employee) => employee.total));
  employees.forEach((employee, index) => {
    const rowY = rowsTop + index * rowHeight;
    const barHeight = Math.max(1, Math.min(2.4, rowHeight * 0.5));
    const baselineY = rowY + rowHeight * 0.65;
    doc.setFont("Roboto", "normal");
    setTextColor(doc, PDF.slate);
    drawFittedText(doc, employee.name, x + 3, baselineY, labelWidth - 1, 5.6, "left", 4.4, true);
    const barY = baselineY - barHeight * 0.78;
    const totalBarWidth = Math.min(plotWidth, employee.total / maxTotal * plotWidth);
    doc.setFillColor(...PDF.line);
    doc.roundedRect(plotX, barY, plotWidth, barHeight, barHeight / 2, barHeight / 2, "F");
    if (totalBarWidth > 0) {
      const values = [employee.fresh, employee.soon, employee.overdue].map((value) => Math.max(0, value));
      const amountTotal = values.reduce((sum, value) => sum + value, 0);
      const colors = [[71, 85, 105], [217, 119, 6], [220, 38, 38]] as PdfColor[];
      let cursor = plotX;
      values.forEach((value, valueIndex) => {
        if (value <= 0 || amountTotal <= 0) return;
        const segmentWidth = totalBarWidth * value / amountTotal;
        doc.setFillColor(...colors[valueIndex]);
        doc.rect(cursor, barY, segmentWidth, barHeight, "F");
        cursor += segmentWidth;
      });
    }
    doc.setFont("Roboto", "bold");
    setTextColor(doc, PDF.ink);
    drawFittedText(doc, formatVND(employee.total), x + width - 3, baselineY, totalWidth, 5.5, "right", 4.5, true);
  });
}

function drawDebtSummaryChart(
  doc: PdfDoc,
  x: number,
  y: number,
  width: number,
  height: number,
  buckets: { fresh: number; soon: number; overdue: number },
  topCustomers: { customer: string; overdue: number }[],
) {
  chartFrame(doc, x, y, width, height, "Cơ cấu tuổi nợ & Top khách hàng");
  const colors = [[71, 85, 105], [217, 119, 6], [220, 38, 38]] as PdfColor[];
  const agingTotal = buckets.fresh + buckets.soon + buckets.overdue;
  const shares = agingTotal > 0
    ? [buckets.fresh, buckets.soon, buckets.overdue].map((value) => value / agingTotal * 100)
    : [0, 0, 0];

  doc.setFont("Roboto", "bold");
  doc.setFontSize(5.8);
  setTextColor(doc, PDF.slate);
  doc.text("Cơ cấu tuổi nợ toàn công ty", x + 3, y + 15);
  drawStackedBar(doc, x + 3, y + 18, width - 6, 5, [buckets.fresh, buckets.soon, buckets.overdue], colors);
  drawLegendItem(doc, x + 3, y + 29, colors[0], `Mới ${percentLabel(shares[0])}`, width - 6);
  drawLegendItem(doc, x + 3, y + 34, colors[1], `Sắp đến hạn ${percentLabel(shares[1])}`, width - 6);
  drawLegendItem(doc, x + 3, y + 39, colors[2], `Quá hạn ${percentLabel(shares[2])}`, width - 6);

  doc.setFont("Roboto", "bold");
  setTextColor(doc, PDF.ink);
  drawFittedText(doc, "Top 5 Khách hàng Nợ quá hạn", x + 3, y + 51, width - 6, 6, "left", 5.1);
  const items = topCustomers.slice(0, 5);
  if (!items.length) {
    doc.setFont("Roboto", "normal");
    doc.setFontSize(5.7);
    setTextColor(doc, PDF.muted);
    doc.text("Không có khoản quá hạn.", x + 3, y + 60);
    return;
  }
  const maxOverdue = Math.max(1, ...items.map((item) => item.overdue));
  const rowHeight = Math.min(6.5, Math.max(4.8, (height - 56) / 5));
  const labelWidth = 25;
  const amountWidth = 20;
  const barX = x + 3 + labelWidth;
  const barWidth = width - labelWidth - amountWidth - 10;
  items.forEach((item, index) => {
    const rowY = y + 56 + index * rowHeight;
    doc.setFont("Roboto", "normal");
    setTextColor(doc, PDF.slate);
    drawFittedText(doc, item.customer, x + 3, rowY + rowHeight * 0.62, labelWidth - 1, 5.2, "left", 4.3, true);
    doc.setFillColor(...PDF.line);
    doc.roundedRect(barX, rowY + rowHeight * 0.3, barWidth, 1.5, 0.7, 0.7, "F");
    doc.setFillColor(220, 38, 38);
    const fillWidth = Math.max(0, barWidth * item.overdue / maxOverdue);
    if (fillWidth > 0) doc.roundedRect(barX, rowY + rowHeight * 0.3, fillWidth, 1.5, 0.7, 0.7, "F");
    doc.setFont("Roboto", "bold");
    setTextColor(doc, PDF.red);
    drawFittedText(doc, formatVND(item.overdue), x + width - 3, rowY + rowHeight * 0.62, amountWidth, 5.1, "right", 4.1, true);
  });
}

// ---- Báo cáo Doanh số ----

export interface SalesReportData {
  scopeLabel: string;
  periodLabel: string;
  netLabel: string;
  gross: number;
  net: number;
  count: number;
  target: number;
  pct: number;
  status: string;
  perEmp: { name: string; sales: number; target: number; count: number; pct: number }[];
}

export async function exportSalesReport(format: ExportFormat, d: SalesReportData) {
  const employeeNet = d.perEmp.reduce((sum, employee) => sum + employee.sales, 0);
  const employeeCount = d.perEmp.reduce((sum, employee) => sum + employee.count, 0);
  const employeeTarget = d.perEmp.reduce((sum, employee) => sum + employee.target, 0);
  const directCompanyNet = d.net - employeeNet;
  const hasDirectCompanyNet = directCompanyNet > 0;
  const exportedAt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date());
  const employeeHead = ["Nhân viên", "Số phiếu", "DT thuần", "Mục tiêu KPI", "Hoàn thành"];
  const employeeExcelRows = d.perEmp.map((employee) => [
    employee.name,
    String(employee.count),
    formatVND(employee.sales),
    employee.target > 0 ? formatVND(employee.target) : "—",
    employee.target > 0 ? percent(employee.pct) : "—",
  ]);
  const totalExcelRows: string[][] = [[
    "Tổng DT thuần Nhân viên",
    String(employeeCount),
    formatVND(employeeNet),
    formatVND(employeeTarget),
    employeeTarget > 0 ? percent(employeeNet / employeeTarget * 100) : "—",
  ]];
  if (hasDirectCompanyNet) {
    totalExcelRows.push(["DT thuần trực tiếp Công ty", "—", formatVND(directCompanyNet), "—", "—"]);
    totalExcelRows.push(["TỔNG DT THUẦN CÔNG TY", String(d.count), formatVND(d.net), d.target > 0 ? formatVND(d.target) : "—", d.target > 0 ? percent(d.pct) : "—"]);
  }
  const base = `Bao-cao-doanh-so-${stamp()}`;
  if (format === "xlsx") {
    const wb = utils.book_new();
    const ws = utils.aoa_to_sheet([
      ["VIETCASA — BÁO CÁO KẾT QUẢ KINH DOANH"],
      ["Phạm vi", d.scopeLabel],
      ["Kỳ báo cáo", d.periodLabel],
      ["Ngày giờ xuất file", exportedAt],
      ["DT thuần Công ty", formatVND(d.net)],
      ["Tổng doanh số gốc", formatVND(d.gross)],
      ["Số phiếu doanh số", String(d.count)],
      ["Hoàn thành KPI", d.target > 0 ? `${percent(d.pct)} (${d.pct >= 100 ? "Đạt KPI" : "Chưa đạt"}) · Mục tiêu ${formatVND(d.target)}` : "— · Chưa đặt KPI"],
      [],
      ["CHI TIẾT DOANH SỐ THEO NHÂN VIÊN"],
      employeeHead,
      ...employeeExcelRows,
      ...totalExcelRows,
    ]);
    ws["!cols"] = [{ wch: 34 }, { wch: 16 }, { wch: 22 }, { wch: 22 }, { wch: 20 }];
    utils.book_append_sheet(wb, ws, "Doanh số");
    writeFile(wb, `${base}.xlsx`);
    return;
  }
  const employeeTotalPct = employeeTarget > 0 ? employeeNet / employeeTarget * 100 : 0;
  const kpiStatus = d.target > 0 ? (d.pct >= 100 ? "Đạt KPI" : "Chưa đạt") : "Chưa đặt KPI";
  const kpiTone = d.target > 0 && d.pct >= 100 ? "green" : "amber";
  const netGrossRatio = d.gross > 0 ? d.net / d.gross * 100 : 0;
  const { doc, autoTable } = await makePdf();
  const title = "BÁO CÁO KẾT QUẢ KINH DOANH";
  const footerNote = "Báo cáo được trích xuất từ hệ thống VietCasa.";
  const decoratedPages = new Set<number>();
  const decoratePage = (pageNumber: number) => {
    drawExecutiveHeader(doc, title, d.scopeLabel, d.periodLabel, exportedAt);
    drawFooterNote(doc, pageNumber, footerNote);
    decoratedPages.add(pageNumber);
  };
  decoratePage(1);

  drawKpiCards(doc, 36, [
    { label: "DT thuần Công ty", value: formatVND(d.net), note: "Nhân viên + trực tiếp Công ty", tone: "primary" },
    { label: "Tổng doanh số gốc", value: formatVND(d.gross), note: "DT thuần / doanh số gốc: " + percentLabel(netGrossRatio) },
    { label: "Số phiếu doanh số", value: d.count.toLocaleString("vi-VN"), note: "Tổng phiếu trong kỳ" },
    {
      label: "Hoàn thành KPI",
      value: d.target > 0 ? percentLabel(d.pct) : "—",
      note: "Mục tiêu: " + (d.target > 0 ? formatVND(d.target) : "Chưa đặt"),
      badge: { text: kpiStatus, tone: kpiTone },
    },
  ]);

  const chartY = 79;
  const chartHeight = Math.min(146, Math.max(76, 24 + d.perEmp.length * 4));
  const chartGap = 4;
  const chartAvailableWidth = PDF.contentWidth - chartGap;
  const leftChartWidth = chartAvailableWidth * 0.55;
  const rightChartWidth = chartAvailableWidth - leftChartWidth;
  drawSalesEmployeeChart(doc, PDF.margin, chartY, leftChartWidth, chartHeight, d.perEmp);
  drawSalesRevenueChart(
    doc,
    PDF.margin + leftChartWidth + chartGap,
    chartY,
    rightChartWidth,
    chartHeight,
    employeeNet,
    directCompanyNet,
    d.net,
    d.gross,
  );

  const body: string[][] = [];
  const rowKinds: ("employee" | "employee-total" | "direct-total" | "company-total")[] = [];
  d.perEmp.forEach((employee) => {
    body.push([
      employee.name,
      employee.count.toLocaleString("vi-VN"),
      formatVND(employee.sales),
      employee.target > 0 ? formatVND(employee.target) : "—",
      employee.target > 0 ? percentLabel(employee.pct) : "—",
    ]);
    rowKinds.push("employee");
  });
  body.push([
    "Tổng DT thuần Nhân viên",
    employeeCount.toLocaleString("vi-VN"),
    formatVND(employeeNet),
    formatVND(employeeTarget),
    employeeTarget > 0 ? percentLabel(employeeTotalPct) : "—",
  ]);
  rowKinds.push("employee-total");
  if (hasDirectCompanyNet) {
    body.push(["DT thuần trực tiếp Công ty", "—", formatVND(directCompanyNet), "—", "—"]);
    rowKinds.push("direct-total");
  }
  body.push([
    "TỔNG DT THUẦN CÔNG TY",
    d.count.toLocaleString("vi-VN"),
    formatVND(d.net),
    d.target > 0 ? formatVND(d.target) : "—",
    d.target > 0 ? percentLabel(d.pct) : "—",
  ]);
  rowKinds.push("company-total");

  const tableStartY = chartY + chartHeight + 7;
  if (tableStartY > PDF.pageHeight - 48) {
    doc.addPage();
    decoratePage(doc.getNumberOfPages());
  }
  const startY = tableStartY > PDF.pageHeight - 48 ? 37 : tableStartY;
  autoTable(doc, {
    head: [["Nhân viên", "Số phiếu", "DT thuần NV", "Mục tiêu KPI", "Hoàn thành"]],
    body,
    startY,
    margin: { top: 37, right: PDF.margin, bottom: 43, left: PDF.margin },
    styles: {
      font: "Roboto",
      fontSize: 7.6,
      textColor: PDF.ink,
      lineColor: PDF.line,
      lineWidth: 0.2,
      cellPadding: 2.1,
      valign: "middle",
      overflow: "linebreak",
      minCellHeight: 7,
    },
    headStyles: { font: "Roboto", fontStyle: "bold", fillColor: PDF.ink, textColor: [255, 255, 255], minCellHeight: 9 },
    columnStyles: {
      0: { cellWidth: 68, halign: "left" },
      1: { cellWidth: 18, halign: "right" },
      2: { cellWidth: 32, halign: "right" },
      3: { cellWidth: 36, halign: "right" },
      4: { cellWidth: 32, halign: "right" },
    },
    didParseCell: (data) => {
      if (data.section !== "body") return;
      const kind = rowKinds[data.row.index];
      if (kind === "employee-total") {
        data.cell.styles.fillColor = [248, 250, 252];
        data.cell.styles.fontStyle = "bold";
      } else if (kind === "direct-total") {
        data.cell.styles.fillColor = [255, 247, 237];
        data.cell.styles.textColor = [154, 52, 18];
        data.cell.styles.fontStyle = "bold";
      } else if (kind === "company-total") {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.textColor = PDF.ink;
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.lineWidth = 0.45;
      }
    },
    didDrawPage: (data) => {
      if (!decoratedPages.has(data.pageNumber)) decoratePage(data.pageNumber);
    },
  });
  const lastPage = doc.getNumberOfPages();
  doc.setPage(lastPage);
  drawSignatures(doc, ["Người lập biểu", "Ban Giám Đốc"]);
  doc.save("Bao-cao-doanh-so-" + stamp() + ".pdf");
}

// ---- Báo cáo Công nợ ----

export interface DebtReportRow {
  customer: string;
  fresh: number; // Công nợ mới (trong hạn)
  soon: number; // Sắp đến hạn
  overdue: number; // Quá hạn
}
export interface DebtReportGroup {
  employee: string;
  rows: DebtReportRow[];
}
export interface DebtReportData {
  scopeLabel: string;
  periodLabel: string;
  totalDebt: number;
  totalSoon: number;
  totalOverdue: number;
  groups: DebtReportGroup[];
}

export async function exportDebtReport(format: ExportFormat, d: DebtReportData) {
  const head = ["Nhân viên", "Khách hàng / Công trình", "Công nợ mới", "Sắp đến hạn", "Quá hạn", "Tổng"];
  const rows: string[][] = [];
  for (const g of d.groups) {
    g.rows.forEach((r, i) => {
      rows.push([i === 0 ? g.employee : "", r.customer, formatVND(r.fresh), formatVND(r.soon), formatVND(r.overdue), formatVND(r.fresh + r.soon + r.overdue)]);
    });
  }
  // Dòng "Tổng" cuối bảng: cộng dồn theo chiều dọc cho mọi cột số tiền.
  const totals = d.groups.reduce(
    (acc, g) => {
      for (const r of g.rows) {
        acc.fresh += r.fresh;
        acc.soon += r.soon;
        acc.overdue += r.overdue;
      }
      return acc;
    },
    { fresh: 0, soon: 0, overdue: 0 },
  );
  rows.push(["Tổng", "", formatVND(totals.fresh), formatVND(totals.soon), formatVND(totals.overdue), formatVND(totals.fresh + totals.soon + totals.overdue)]);
  const summary: [string, string][] = [
    ["Phạm vi", d.scopeLabel],
    ["Kỳ báo cáo", d.periodLabel],
    ["Tổng công nợ phải thu", formatVND(d.totalDebt)],
    ["Sắp đến hạn (<7 ngày)", formatVND(d.totalSoon)],
    ["Quá hạn", formatVND(d.totalOverdue)],
  ];
  const base = `Bao-cao-cong-no-${stamp()}`;
  if (format === "xlsx") {
    const wb = utils.book_new();
    const ws = utils.aoa_to_sheet([["BÁO CÁO CÔNG NỢ — VIETCASA"], [], ...summary, [], head, ...rows]);
    ws["!cols"] = [{ wch: 24 }, { wch: 32 }, { wch: 20 }, { wch: 20 }, { wch: 20 }, { wch: 20 }];
    utils.book_append_sheet(wb, ws, "Công nợ");
    writeFile(wb, `${base}.xlsx`);
    return;
  }
  const exportedAt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date());
  const { doc, autoTable } = await makePdf();
  const title = "BÁO CÁO CÔNG NỢ PHẢI THU";
  const footerNote = "Công nợ phản ánh số còn phải thu theo phạm vi báo cáo. - Hệ thống VietCasa.";
  const decoratedPages = new Set<number>();
  const decoratePage = (pageNumber: number) => {
    drawExecutiveHeader(doc, title, d.scopeLabel, d.periodLabel, exportedAt);
    drawFooterNote(doc, pageNumber, footerNote);
    decoratedPages.add(pageNumber);
  };
  decoratePage(1);

  const overduePercent = d.totalDebt > 0 ? d.totalOverdue / d.totalDebt * 100 : 0;
  drawKpiCards(doc, 36, [
    { label: "Tổng công nợ phải thu", value: formatVND(d.totalDebt), tone: "primary" },
    { label: "Công nợ mới", value: formatVND(totals.fresh), note: "Trong hạn" },
    { label: "Sắp đến hạn (<7 ngày)", value: formatVND(d.totalSoon), tone: "amber" },
    {
      label: "Quá hạn",
      value: formatVND(d.totalOverdue),
      tone: "red",
      badge: { text: percentLabel(overduePercent) + " tỷ trọng quá hạn", tone: "red" },
    },
  ]);

  const employeeAging = d.groups.map((group) => {
    const bucket = group.rows.reduce(
      (sum, row) => ({ fresh: sum.fresh + row.fresh, soon: sum.soon + row.soon, overdue: sum.overdue + row.overdue }),
      { fresh: 0, soon: 0, overdue: 0 },
    );
    return { name: group.employee, ...bucket, total: bucket.fresh + bucket.soon + bucket.overdue };
  }).sort((a, b) => b.total - a.total);

  const customersByName = new Map<string, number>();
  d.groups.forEach((group) => {
    group.rows.forEach((row) => {
      const customer = row.customer.trim() || "Khách hàng chưa đặt tên";
      customersByName.set(customer, (customersByName.get(customer) ?? 0) + row.overdue);
    });
  });
  const topCustomers = Array.from(customersByName, ([customer, overdue]) => ({ customer, overdue }))
    .filter((customer) => customer.overdue > 0)
    .sort((a, b) => b.overdue - a.overdue)
    .slice(0, 5);

  const chartY = 79;
  const chartHeight = Math.min(146, Math.max(96, 26 + employeeAging.length * 4));
  const chartGap = 4;
  const chartAvailableWidth = PDF.contentWidth - chartGap;
  const leftChartWidth = chartAvailableWidth * 0.55;
  const rightChartWidth = chartAvailableWidth - leftChartWidth;
  drawDebtEmployeeChart(doc, PDF.margin, chartY, leftChartWidth, chartHeight, employeeAging);
  drawDebtSummaryChart(
    doc,
    PDF.margin + leftChartWidth + chartGap,
    chartY,
    rightChartWidth,
    chartHeight,
    { fresh: totals.fresh, soon: totals.soon, overdue: totals.overdue },
    topCustomers,
  );

  const body: string[][] = [];
  const rowMetadata: { kind: "detail" | "subtotal" | "grand-total"; amounts: [number, number, number, number] }[] = [];
  d.groups.forEach((group) => {
    const groupTotals = group.rows.reduce(
      (sum, row) => ({ fresh: sum.fresh + row.fresh, soon: sum.soon + row.soon, overdue: sum.overdue + row.overdue }),
      { fresh: 0, soon: 0, overdue: 0 },
    );
    group.rows.forEach((row, index) => {
      const rowTotal = row.fresh + row.soon + row.overdue;
      body.push([
        index === 0 ? group.employee : "",
        row.customer,
        formatVND(row.fresh),
        formatVND(row.soon),
        formatVND(row.overdue),
        formatVND(rowTotal),
      ]);
      rowMetadata.push({ kind: "detail", amounts: [row.fresh, row.soon, row.overdue, rowTotal] });
    });
    const groupTotal = groupTotals.fresh + groupTotals.soon + groupTotals.overdue;
    body.push([
      "Cộng — " + group.employee,
      "",
      formatVND(groupTotals.fresh),
      formatVND(groupTotals.soon),
      formatVND(groupTotals.overdue),
      formatVND(groupTotal),
    ]);
    rowMetadata.push({ kind: "subtotal", amounts: [groupTotals.fresh, groupTotals.soon, groupTotals.overdue, groupTotal] });
  });
  body.push([
    "TỔNG CỘNG",
    "",
    formatVND(totals.fresh),
    formatVND(totals.soon),
    formatVND(totals.overdue),
    formatVND(d.totalDebt),
  ]);
  rowMetadata.push({ kind: "grand-total", amounts: [totals.fresh, totals.soon, totals.overdue, d.totalDebt] });

  const tableStartY = chartY + chartHeight + 7;
  if (tableStartY > PDF.pageHeight - 48) {
    doc.addPage();
    decoratePage(doc.getNumberOfPages());
  }
  const startY = tableStartY > PDF.pageHeight - 48 ? 37 : tableStartY;
  autoTable(doc, {
    head: [["Nhân viên", "Khách hàng / Công trình", "Công nợ mới", "Sắp đến hạn", "Quá hạn", "Tổng"]],
    body,
    startY,
    margin: { top: 37, right: PDF.margin, bottom: 43, left: PDF.margin },
    styles: {
      font: "Roboto",
      fontSize: 6.8,
      textColor: PDF.ink,
      lineColor: PDF.line,
      lineWidth: 0.2,
      cellPadding: 1.9,
      valign: "middle",
      overflow: "linebreak",
      minCellHeight: 7,
    },
    headStyles: { font: "Roboto", fontStyle: "bold", fillColor: PDF.ink, textColor: [255, 255, 255], minCellHeight: 9 },
    columnStyles: {
      0: { cellWidth: 25, halign: "left" },
      1: { cellWidth: 53, halign: "left" },
      2: { cellWidth: 27, halign: "right" },
      3: { cellWidth: 27, halign: "right" },
      4: { cellWidth: 27, halign: "right" },
      5: { cellWidth: 27, halign: "right" },
    },
    rowPageBreak: "avoid",
    didParseCell: (data) => {
      if (data.section !== "body") return;
      const metadata = rowMetadata[data.row.index];
      if (!metadata) return;
      if (metadata.kind === "subtotal" || metadata.kind === "grand-total") {
        data.cell.styles.fillColor = metadata.kind === "grand-total" ? [241, 245, 249] : [248, 250, 252];
        data.cell.styles.fontStyle = "bold";
        if (data.column.index === 0) {
          data.cell.colSpan = 2;
          data.cell.styles.halign = "left";
        }
      }
      if (data.column.index >= 2) {
        const amount = metadata.amounts[data.column.index - 2];
        if (amount === 0) {
          data.cell.styles.textColor = [148, 163, 184];
        } else if (data.column.index === 4 && amount > 0) {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = "bold";
        } else if (data.column.index === 3 && amount > 0) {
          data.cell.styles.textColor = [180, 83, 9];
        }
      }
    },
    didDrawPage: (data) => {
      if (!decoratedPages.has(data.pageNumber)) decoratePage(data.pageNumber);
    },
  });
  const lastPage = doc.getNumberOfPages();
  doc.setPage(lastPage);
  drawSignatures(doc, ["Người lập biểu", "Kế toán công nợ", "Ban Giám Đốc"]);
  doc.save("Bao-cao-cong-no-" + stamp() + ".pdf");
}
