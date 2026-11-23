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
  const employeeNet = d.perEmp.reduce((sum, employee) => sum + employee.sales, 0);
  const employeeCount = d.perEmp.reduce((sum, employee) => sum + employee.count, 0);
  const employeeTarget = d.perEmp.reduce((sum, employee) => sum + employee.target, 0);
  const directCompanyNet = d.net - employeeNet;
  const hasDirectCompanyNet = directCompanyNet > 0;
  const exportedAt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date());
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
  const amount = (value: number) => escapeHtml(formatVND(value));
  const percent = (value: number) => `${value.toFixed(1)}%`;
  const completionCell = (value: number, hasTarget: boolean) => {
    if (!hasTarget) return '<span class="no-target">—</span>';
    const color = value >= 100 ? "#15803D" : "#C2410C";
    const width = Math.min(100, Math.max(0, value));
    return `<div class="completion"><span>${percent(value)}</span><span class="progress" aria-hidden="true"><span style="width:${width}%;background:${color}"></span></span></div>`;
  };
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
  const employeeRows = d.perEmp.map((employee) => `
    <tr>
      <td class="employee-name">${escapeHtml(employee.name)}</td>
      <td class="number">${employee.count}</td>
      <td class="number">${amount(employee.sales)}</td>
      <td class="number">${employee.target > 0 ? amount(employee.target) : "—"}</td>
      <td class="number">${completionCell(employee.pct, employee.target > 0)}</td>
    </tr>`).join("");
  const employeeTotalPct = employeeTarget > 0 ? employeeNet / employeeTarget * 100 : 0;
  const companyTotals = hasDirectCompanyNet ? `
    <tr class="direct-total">
      <td>DT thuần trực tiếp Công ty</td><td class="number">—</td><td class="number">${amount(directCompanyNet)}</td><td class="number">—</td><td class="number">—</td>
    </tr>
    <tr class="company-total">
      <td>TỔNG DT THUẦN CÔNG TY</td><td class="number">${d.count}</td><td class="number">${amount(d.net)}</td><td class="number">${d.target > 0 ? amount(d.target) : "—"}</td><td class="number">${completionCell(d.pct, d.target > 0)}</td>
    </tr>` : "";
  const kpiStatus = d.target > 0 ? (d.pct >= 100 ? "Đạt KPI" : "Chưa đạt") : "Chưa đặt KPI";
  const kpiClass = d.target > 0 ? (d.pct >= 100 ? "good" : "behind") : "unset";
  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${base}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    :root { color-scheme: light; font-family: Arial, Helvetica, sans-serif; color: #0F172A; background: #fff; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #fff; color: #0F172A; font-size: 10pt; }
    .report { width: 100%; max-width: 186mm; margin: 0 auto; }
    .header { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; align-items: start; padding-bottom: 6mm; border-bottom: 1px solid #CBD5E1; }
    .brand { margin: 0; color: #1E293B; font-size: 21pt; font-weight: 800; letter-spacing: .12em; }
    .brand span { color: #C2410C; }
    h1 { margin: 2mm 0 0; color: #1E293B; font-size: 14pt; line-height: 1.25; letter-spacing: .015em; }
    .meta { display: grid; gap: 2.2mm; margin: 0; }
    .meta div { display: grid; grid-template-columns: 27mm 1fr; gap: 2mm; }
    .meta dt { color: #64748B; }
    .meta dd { margin: 0; text-align: right; font-weight: 600; overflow-wrap: anywhere; }
    .overview { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3mm; margin: 6mm 0 8mm; }
    .card { min-height: 27mm; padding: 4mm 3.5mm; border: 1px solid #E2E8F0; border-radius: 3mm; background: #F8FAFC; }
    .card.primary { border-color: #1E293B; background: #1E293B; color: #fff; }
    .card-label { min-height: 8mm; color: #64748B; font-size: 8pt; font-weight: 600; line-height: 1.25; }
    .primary .card-label { color: #FED7AA; }
    .card-value { margin-top: 2mm; color: #0F172A; font-size: 12pt; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
    .primary .card-value { color: #fff; font-size: 13pt; }
    .card-note { margin-top: 1.5mm; color: #64748B; font-size: 7.5pt; line-height: 1.25; }
    .primary .card-note { color: #CBD5E1; }
    .badge { display: inline-block; margin-top: 1.5mm; padding: 1mm 2mm; border-radius: 999px; font-size: 7pt; font-weight: 700; }
    .badge.good { background: #DCFCE7; color: #166534; }
    .badge.behind { background: #FFEDD5; color: #9A3412; }
    .badge.unset { background: #E2E8F0; color: #475569; }
    h2 { margin: 0 0 3mm; color: #1E293B; font-size: 11pt; letter-spacing: .04em; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8.5pt; }
    col.name { width: 30%; } col.count { width: 12%; } col.sales { width: 20%; } col.target { width: 20%; } col.pct { width: 18%; }
    thead { display: table-header-group; }
    th, td { padding: 2.7mm 2mm; border: 1px solid #E2E8F0; vertical-align: middle; }
    th { background: #F1F5F9; color: #0F172A; font-weight: 700; text-align: right; }
    th:first-child { text-align: left; }
    td { background: #fff; }
    td.employee-name { text-align: left; overflow-wrap: anywhere; }
    .number { text-align: right; font-variant-numeric: tabular-nums; }
    .completion { display: grid; justify-items: end; gap: 1.4mm; white-space: nowrap; }
    .progress { display: block; width: 19mm; height: 1.5mm; overflow: hidden; border-radius: 99px; background: #E2E8F0; }
    .progress span { display: block; height: 100%; border-radius: inherit; }
    .no-target { color: #94A3B8; }
    .employee-total td { background: #F8FAFC; font-weight: 700; }
    .direct-total td { background: #FFF7ED; font-weight: 600; }
    .company-total td { border-top: 2px solid #1E293B; background: #F1F5F9; color: #1E293B; font-weight: 800; }
    .footer { display: grid; grid-template-columns: 1.3fr 1fr; gap: 10mm; align-items: end; margin-top: 10mm; padding-top: 4mm; border-top: 1px solid #E2E8F0; }
    .source { color: #64748B; font-size: 7.5pt; line-height: 1.5; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; text-align: center; }
    .signature { min-height: 23mm; color: #334155; font-size: 8pt; font-weight: 700; }
    .signature span { display: block; margin-top: 18mm; padding-top: 2mm; border-top: 1px solid #94A3B8; }
    @media print {
      html, body { width: 100%; margin: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .report { max-width: none; margin: 0; }
      .header, .overview, .footer { break-inside: avoid; page-break-inside: avoid; }
      tr, th, td { break-inside: avoid; page-break-inside: avoid; }
      .company-total { break-before: avoid; page-break-before: avoid; }
    }
    @media screen {
      body { padding: 12mm; background: #E2E8F0; }
      .report { padding: 12mm; background: white; box-shadow: 0 8px 30px #0F172A1A; }
    }
  </style>
</head>
<body>
  <main class="report">
    <header class="header">
      <div><p class="brand">VIET<span>CASA</span></p><h1>BÁO CÁO KẾT QUẢ KINH DOANH</h1></div>
      <dl class="meta">
        <div><dt>Phạm vi</dt><dd>${escapeHtml(d.scopeLabel)}</dd></div>
        <div><dt>Kỳ báo cáo</dt><dd>${escapeHtml(d.periodLabel)}</dd></div>
        <div><dt>Ngày giờ xuất file</dt><dd>${escapeHtml(exportedAt)}</dd></div>
      </dl>
    </header>
    <section class="overview" aria-label="Tổng quan">
      <article class="card primary"><div class="card-label">DT thuần Công ty</div><div class="card-value">${amount(d.net)}</div><div class="card-note">NV + DT thuần trực tiếp Công ty</div></article>
      <article class="card"><div class="card-label">Tổng doanh số gốc</div><div class="card-value">${amount(d.gross)}</div></article>
      <article class="card"><div class="card-label">Số phiếu doanh số</div><div class="card-value">${d.count.toLocaleString("vi-VN")}</div></article>
      <article class="card"><div class="card-label">Hoàn thành KPI</div><div class="card-value">${d.target > 0 ? percent(d.pct) : "—"}</div><div class="card-note">Mục tiêu: ${d.target > 0 ? amount(d.target) : "Chưa đặt"}</div><span class="badge ${kpiClass}">${kpiStatus}</span></article>
    </section>
    <section>
      <h2>CHI TIẾT DOANH SỐ THEO NHÂN VIÊN</h2>
      <table>
        <colgroup><col class="name"><col class="count"><col class="sales"><col class="target"><col class="pct"></colgroup>
        <thead><tr><th>Nhân viên</th><th>Số phiếu</th><th>DT thuần</th><th>Mục tiêu KPI</th><th>Hoàn thành</th></tr></thead>
        <tbody>
          ${employeeRows}
          <tr class="employee-total"><td>Tổng DT thuần Nhân viên</td><td class="number">${employeeCount}</td><td class="number">${amount(employeeNet)}</td><td class="number">${amount(employeeTarget)}</td><td class="number">${completionCell(employeeTotalPct, employeeTarget > 0)}</td></tr>
          ${companyTotals}
        </tbody>
      </table>
    </section>
    <footer class="footer">
      <div class="source">Nguồn trích xuất: Hệ thống VietCasa<br>DT thuần Công ty = Tổng DT thuần NV + DT thuần trực tiếp Công ty</div>
      <div class="signatures"><div class="signature"><span>Người lập biểu</span></div><div class="signature"><span>Ban Giám Đốc</span></div></div>
    </footer>
  </main>
  <script>window.addEventListener("load", () => setTimeout(() => window.print(), 250));</script>
</body>
</html>`;
  const reportWindow = window.open("", "_blank");
  if (!reportWindow) throw new Error("Trình duyệt đang chặn cửa sổ in báo cáo.");
  reportWindow.document.open();
  reportWindow.document.write(html);
  reportWindow.document.close();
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
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
  const amount = (value: number) => escapeHtml(formatVND(value));
  const amountCell = (value: number, kind: "fresh" | "soon" | "overdue") => {
    const state = value === 0 ? "amount-zero" : kind === "soon" ? "amount-soon" : kind === "overdue" ? "amount-overdue" : "";
    return `<span class="${state}">${amount(value)}</span>`;
  };
  const employeeRows = d.groups.map((g) => {
    const groupTotals = g.rows.reduce(
      (acc, r) => ({ fresh: acc.fresh + r.fresh, soon: acc.soon + r.soon, overdue: acc.overdue + r.overdue }),
      { fresh: 0, soon: 0, overdue: 0 },
    );
    const customerRows = g.rows.map((r, i) => `
          <tr>
            <td class="employee-name">${i === 0 ? escapeHtml(g.employee) : ""}</td>
            <td class="customer-name">${escapeHtml(r.customer)}</td>
            <td class="number">${amountCell(r.fresh, "fresh")}</td>
            <td class="number">${amountCell(r.soon, "soon")}</td>
            <td class="number">${amountCell(r.overdue, "overdue")}</td>
            <td class="number">${amount(r.fresh + r.soon + r.overdue)}</td>
          </tr>`).join("");
    return `<tbody class="employee-group">
        ${customerRows}
        <tr class="employee-total">
          <td colspan="2">Cộng — ${escapeHtml(g.employee)}</td>
          <td class="number">${amountCell(groupTotals.fresh, "fresh")}</td>
          <td class="number">${amountCell(groupTotals.soon, "soon")}</td>
          <td class="number">${amountCell(groupTotals.overdue, "overdue")}</td>
          <td class="number">${amount(groupTotals.fresh + groupTotals.soon + groupTotals.overdue)}</td>
        </tr>
      </tbody>`;
  }).join("");
  const overduePercent = d.totalDebt > 0 ? (d.totalOverdue / d.totalDebt * 100).toFixed(1) : "0.0";
  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${base}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    :root { color-scheme: light; font-family: Arial, Helvetica, sans-serif; color: #0F172A; background: #fff; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #fff; color: #0F172A; font-size: 9pt; }
    .report { width: 100%; max-width: 186mm; margin: 0 auto; }
    .header { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; align-items: start; padding-bottom: 5mm; border-bottom: 1px solid #CBD5E1; }
    .brand { margin: 0; color: #1E293B; font-size: 21pt; font-weight: 800; letter-spacing: .12em; }
    .brand span { color: #C2410C; }
    h1 { margin: 2mm 0 0; color: #1E293B; font-size: 14pt; line-height: 1.25; letter-spacing: .015em; }
    .meta { display: grid; gap: 2mm; margin: 0; }
    .meta div { display: grid; grid-template-columns: 27mm 1fr; gap: 2mm; }
    .meta dt { color: #64748B; }
    .meta dd { margin: 0; text-align: right; font-weight: 600; overflow-wrap: anywhere; }
    .overview { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3mm; margin: 5mm 0 7mm; }
    .card { min-height: 26mm; padding: 3.5mm 3mm; border: 1px solid #E2E8F0; border-radius: 3mm; background: #F8FAFC; }
    .card.primary { border-color: #1E293B; background: #1E293B; color: #fff; }
    .card.soon { border-color: #FDE68A; background: #FFFBEB; }
    .card.overdue { border-color: #FECACA; background: #FEF2F2; }
    .card-label { min-height: 8mm; color: #64748B; font-size: 7.5pt; font-weight: 600; line-height: 1.25; }
    .primary .card-label { color: #FED7AA; }
    .soon .card-label, .soon .card-value { color: #B45309; }
    .overdue .card-label, .overdue .card-value { color: #B91C1C; }
    .card-value { margin-top: 2mm; color: #0F172A; font-size: 10pt; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
    .primary .card-value { color: #fff; font-size: 11pt; }
    .badge { display: inline-block; margin-top: 1.5mm; padding: 1mm 1.8mm; border-radius: 999px; background: #FEE2E2; color: #991B1B; font-size: 6.5pt; font-weight: 700; }
    h2 { margin: 0 0 2.5mm; color: #1E293B; font-size: 10pt; letter-spacing: .035em; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 7.2pt; }
    col.employee { width: 16%; } col.customer { width: 28%; } col.money { width: 14%; }
    thead { display: table-header-group; }
    th, td { padding: 1.8mm 1.4mm; border: 1px solid #E2E8F0; vertical-align: middle; }
    th { background: #F1F5F9; color: #0F172A; font-weight: 700; text-align: left; }
    th.number, td.number { text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    .employee-name, .customer-name { text-align: left; overflow-wrap: anywhere; }
    .employee-name { font-weight: 600; }
    .amount-zero { color: #94A3B8; }
    .amount-soon { color: #B45309; }
    .amount-overdue { color: #B91C1C; font-weight: 600; }
    .employee-total td { background: #F8FAFC; font-weight: 600; }
    .employee-total td:first-child { text-align: left; }
    .grand-total td { border-top: 2px solid #1E293B; background: #F1F5F9; color: #0F172A; font-weight: 800; }
    .grand-total td.number { text-align: right; }
    .grand-total .amount-overdue { font-weight: 800; }
    .footer { display: grid; grid-template-columns: 1fr 1.7fr; gap: 7mm; align-items: end; margin-top: 8mm; padding-top: 4mm; border-top: 1px solid #E2E8F0; }
    .source { color: #64748B; font-size: 7.5pt; line-height: 1.5; }
    .signatures { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4mm; text-align: center; }
    .signature { min-height: 22mm; color: #334155; font-size: 7.5pt; font-weight: 700; }
    .signature span { display: block; margin-top: 17mm; padding-top: 2mm; border-top: 1px solid #94A3B8; }
    @media print {
      html, body { width: 100%; margin: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .report { max-width: none; margin: 0; }
      .header, .overview, .footer { break-inside: avoid; page-break-inside: avoid; }
      tr, th, td { break-inside: avoid; page-break-inside: avoid; }
      .employee-total { break-before: avoid; page-break-before: avoid; }
    }
    @media screen {
      body { padding: 12mm; background: #E2E8F0; }
      .report { padding: 12mm; background: white; box-shadow: 0 8px 30px #0F172A1A; }
    }
  </style>
</head>
<body>
  <main class="report">
    <header class="header">
      <div><p class="brand">VIET<span>CASA</span></p><h1>BÁO CÁO CÔNG NỢ PHẢI THU</h1></div>
      <dl class="meta">
        <div><dt>Phạm vi</dt><dd>${escapeHtml(d.scopeLabel)}</dd></div>
        <div><dt>Kỳ báo cáo</dt><dd>${escapeHtml(d.periodLabel)}</dd></div>
        <div><dt>Ngày giờ xuất file</dt><dd>${escapeHtml(exportedAt)}</dd></div>
      </dl>
    </header>
    <section class="overview" aria-label="Tổng quan">
      <article class="card primary"><div class="card-label">Tổng công nợ phải thu</div><div class="card-value">${amount(d.totalDebt)}</div></article>
      <article class="card"><div class="card-label">Công nợ mới</div><div class="card-value">${amount(totals.fresh)}</div></article>
      <article class="card soon"><div class="card-label">Sắp đến hạn (&lt;7 ngày)</div><div class="card-value">${amount(d.totalSoon)}</div></article>
      <article class="card overdue"><div class="card-label">Quá hạn</div><div class="card-value">${amount(d.totalOverdue)}</div><span class="badge">${overduePercent}% tỷ trọng quá hạn</span></article>
    </section>
    <section>
      <h2>CHI TIẾT CÔNG NỢ THEO NHÂN VIÊN &amp; KHÁCH HÀNG</h2>
      <table>
        <colgroup><col class="employee"><col class="customer"><col class="money"><col class="money"><col class="money"><col class="money"></colgroup>
        <thead><tr><th>Nhân viên</th><th>Khách hàng / Công trình</th><th class="number">Công nợ mới</th><th class="number">Sắp đến hạn</th><th class="number">Quá hạn</th><th class="number">Tổng</th></tr></thead>
        ${employeeRows}
        <tbody>
          <tr class="grand-total">
            <td colspan="2">TỔNG CỘNG</td>
            <td class="number">${amountCell(totals.fresh, "fresh")}</td>
            <td class="number">${amountCell(totals.soon, "soon")}</td>
            <td class="number">${amountCell(totals.overdue, "overdue")}</td>
            <td class="number">${amount(d.totalDebt)}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <footer class="footer">
      <div class="source">Nguồn trích xuất từ hệ thống VietCasa</div>
      <div class="signatures"><div class="signature"><span>Người lập biểu</span></div><div class="signature"><span>Kế toán công nợ</span></div><div class="signature"><span>Ban Giám Đốc</span></div></div>
    </footer>
  </main>
  <script>window.addEventListener("load", () => setTimeout(() => window.print(), 250));</script>
</body>
</html>`;
  const reportWindow = window.open("", "_blank");
  if (!reportWindow) throw new Error("Trình duyệt đang chặn cửa sổ in báo cáo.");
  reportWindow.document.open();
  reportWindow.document.write(html);
  reportWindow.document.close();
}
