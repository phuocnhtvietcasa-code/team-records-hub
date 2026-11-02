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

async function makePdf(title: string, subtitle: string) {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape" });
  doc.addFileToVFS("Roboto-Regular.ttf", ROBOTO_REGULAR_B64);
  doc.addFileToVFS("Roboto-Bold.ttf", ROBOTO_BOLD_B64);
  doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  doc.addFont("Roboto-Bold.ttf", "Roboto", "bold");
  doc.setFont("Roboto", "bold");
  doc.setFontSize(15);
  doc.text(title, 14, 16);
  doc.setFont("Roboto", "normal");
  doc.setFontSize(10);
  doc.text(subtitle, 14, 23);
  return { doc, autoTable };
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
  const overview: [string, string][] = [
    ["Phạm vi", d.scopeLabel],
    ["Kỳ báo cáo", d.periodLabel],
    ["Tổng doanh số gốc", formatVND(d.gross)],
    [d.netLabel, formatVND(d.net)],
    ["Số phiếu doanh số", String(d.count)],
    ["Mục tiêu KPI", d.target > 0 ? formatVND(d.target) : "Chưa đặt"],
    ["Hoàn thành KPI", d.target > 0 ? `${d.pct.toFixed(1)}% (${d.status})` : "—"],
  ];
  const empHead = ["Nhân viên", "Số phiếu", d.netLabel.replace("DT thuần", "DT thuần"), "Mục tiêu KPI", "Hoàn thành"];
  const empRows = d.perEmp.map((e) => [
    e.name,
    String(e.count),
    formatVND(e.sales),
    e.target > 0 ? formatVND(e.target) : "—",
    e.target > 0 ? `${e.pct.toFixed(1)}%` : "—",
  ]);
  const base = `Bao-cao-doanh-so-${stamp()}`;
  if (format === "xlsx") {
    const wb = utils.book_new();
    const ws = utils.aoa_to_sheet([["BÁO CÁO DOANH SỐ — VIETCASA"], [], ...overview, [], ["CHI TIẾT THEO NHÂN VIÊN"], empHead, ...empRows]);
    ws["!cols"] = [{ wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 14 }];
    utils.book_append_sheet(wb, ws, "Doanh số");
    writeFile(wb, `${base}.xlsx`);
    return;
  }
  const { doc, autoTable } = await makePdf("BÁO CÁO DOANH SỐ — VIETCASA", `${d.scopeLabel} · ${d.periodLabel}`);
  autoTable(doc, {
    startY: 28,
    head: [["Chỉ số", "Giá trị"]],
    body: overview,
    styles: { font: "Roboto", fontSize: 9 },
    headStyles: { font: "Roboto", fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });
  autoTable(doc, {
    startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
    head: [empHead],
    body: empRows,
    styles: { font: "Roboto", fontSize: 9 },
    headStyles: { font: "Roboto", fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });
  doc.save(`${base}.pdf`);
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
  const { doc, autoTable } = await makePdf("BÁO CÁO CÔNG NỢ — VIETCASA", `${d.scopeLabel} · ${d.periodLabel}`);
  autoTable(doc, {
    startY: 28,
    head: [["Chỉ số", "Giá trị"]],
    body: summary,
    styles: { font: "Roboto", fontSize: 9 },
    headStyles: { font: "Roboto", fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });
  autoTable(doc, {
    startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
    head: [head],
    body: rows,
    styles: { font: "Roboto", fontSize: 9 },
    headStyles: { font: "Roboto", fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });
  doc.save(`${base}.pdf`);
}
