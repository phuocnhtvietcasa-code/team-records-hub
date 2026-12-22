import { utils, writeFile } from "xlsx";
import { formatVND } from "./finance";
import { ROBOTO_REGULAR_B64 } from "@/assets/roboto-regular-base64";
import { ROBOTO_BOLD_B64 } from "@/assets/roboto-bold-base64";
import type { CustomerDeposit, DepositAllocation, Employee, SalesRecord } from "@/lib/data";

export type ExportFormat = "pdf" | "xlsx";

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type PdfDoc = import("jspdf").jsPDF;
type PdfDocWithTable = PdfDoc & { lastAutoTable?: { finalY: number } };
type PdfColor = [number, number, number];

const MARGIN = 12;
const CONTENT_W = 273;
const PAGE_W = 297;
const PAGE_H = 210;
const C = {
  orange: [240, 78, 0] as PdfColor,
  softOrange: [255, 244, 237] as PdfColor,
  charcoal: [45, 46, 48] as PdfColor,
  slate: [77, 77, 79] as PdfColor,
  white: [255, 255, 255] as PdfColor,
  backdrop: [247, 247, 248] as PdfColor,
  border: [229, 231, 235] as PdfColor,
  green: [22, 163, 74] as PdfColor,
  amber: [217, 119, 6] as PdfColor,
  red: [220, 38, 38] as PdfColor,
  muted: [156, 163, 175] as PdfColor,
  fresh: [100, 116, 139] as PdfColor,
};
const FONT_FALLBACK = '"Segoe UI", Arial, sans-serif';
let fontsPromise: Promise<string> | undefined;
let logoDataUrlPromise: Promise<{ dataUrl: string; width: number; height: number } | null> | undefined;
let loadedLogo: { dataUrl: string; width: number; height: number } | null = null;
let chartFontFamily = FONT_FALLBACK;

function safeNumber(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}
function signedNumber(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function formatCompactVND(v: unknown): string {
  const n = signedNumber(v);
  if (n === 0) return "0 ₫";
  const abs = Math.abs(n);
  const [amount, suffix] = abs >= 1_000_000_000 ? [abs / 1_000_000_000, " tỷ"] : abs >= 1_000_000 ? [abs / 1_000_000, " tr"] : abs >= 1_000 ? [abs / 1_000, " k"] : [abs, " ₫"];
  const sign = n < 0 ? "−" : "";
  return `${sign}${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: amount < 10 ? 2 : 0 }).format(amount)}${suffix}`;
}
function formatPercent(v: unknown, digits = 1): string {
  const n = Number(v);
  return `${new Intl.NumberFormat("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number.isFinite(n) ? n : 0)}%`;
}
function percentLabel(value: number) { return formatPercent(value); }
function fitCanvasText(ctx: CanvasRenderingContext2D, value: unknown, maxWidth: number): string {
  const text = String(value ?? "");
  if (!(maxWidth > 0)) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length && ctx.measureText(`${chars.join("")}…`).width > maxWidth) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}
function fitPdfText(doc: PdfDoc, value: unknown, maxWidth: number): string {
  const text = String(value ?? "");
  if (!(maxWidth > 0)) return "";
  let size = doc.getFontSize();
  while (size > 5 && doc.getTextWidth(text) > maxWidth) { size = Math.max(5, size - 0.25); doc.setFontSize(size); }
  if (doc.getTextWidth(text) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length && doc.getTextWidth(`${chars.join("")}…`) > maxWidth) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}
function wrapCanvasText(ctx: CanvasRenderingContext2D, value: unknown, maxWidth: number, maxLines = 2): string[] {
  const words = String(value ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length || maxLines < 1) return [];
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    if (lines.length === maxLines - 1) {
      lines.push(fitCanvasText(ctx, [line, ...words.slice(i)].filter(Boolean).join(" "), maxWidth));
      return lines;
    }
    const word = words[i] ?? "";
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) { lines.push(line); line = word; }
    else line = candidate;
  }
  if (line) lines.push(fitCanvasText(ctx, line, maxWidth));
  return lines;
}
function shortenCustomerForChart(name: unknown): string {
  const original = String(name ?? "").trim();
  let value = original;
  const prefixes = [/^CÔNG\s+TY\s+/i, /^CTY\.?\s+/i, /^TRÁCH\s+NHIỆM\s+HỮU\s+HẠN\s+/i, /^TNHH\s+/i, /^CỔ\s+PHẦN\s+/i, /^CP\.?\s+/i, /^DESIGN\s*&\s*BUILD\s+/i, /^(TƯ\s+VẤN|ĐẦU\s+TƯ|THIẾT\s+KẾ|XÂY\s+DỰNG|KIẾN\s+TRÚC|NỘI\s+THẤT|VÀ)\s+/i];
  let changed = true;
  while (changed && value) {
    changed = false;
    value = value.replace(/^[\s\-–—&]+|[\s\-–—&]+$/g, "").trim();
    for (const prefix of prefixes) {
      if (prefix.test(value)) { value = value.replace(prefix, "").trim(); changed = true; break; }
    }
  }
  return value || original;
}
function hexColor(rgb: PdfColor): string { return `#${rgb.map((n) => n.toString(16).padStart(2, "0")).join("")}`; }
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (!(w > 0 && h > 0)) return;
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath(); ctx.roundRect(x, y, w, h, radius);
}
function loadFonts(): Promise<string> {
  fontsPromise ??= (async () => {
    try {
      if (typeof document === "undefined" || !document.fonts || typeof FontFace === "undefined") return FONT_FALLBACK;
      const regular = new FontFace("Roboto", `url(data:font/ttf;base64,${ROBOTO_REGULAR_B64})`, { weight: "400" });
      const bold = new FontFace("Roboto", `url(data:font/ttf;base64,${ROBOTO_BOLD_B64})`, { weight: "700" });
      const loaded = await Promise.all([regular.load(), bold.load()]);
      loaded.forEach((font) => document.fonts.add(font));
      chartFontFamily = 'Roboto, "Segoe UI", Arial, sans-serif';
      return chartFontFamily;
    } catch { return FONT_FALLBACK; }
  })();
  return fontsPromise;
}
function loadLogo(): Promise<{ dataUrl: string; width: number; height: number } | null> {
  logoDataUrlPromise ??= new Promise((resolve) => {
    try {
      const image = new Image();
      image.onload = () => {
        try {
          if (!image.naturalWidth || !image.naturalHeight) { resolve(null); return; }
          const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
          const ctx = canvas.getContext("2d");
          if (!ctx) { resolve(null); return; }
          ctx.drawImage(image, 0, 0); resolve({ dataUrl: canvas.toDataURL("image/png"), width: image.naturalWidth, height: image.naturalHeight });
        } catch { resolve(null); }
      };
      image.onerror = () => resolve(null); image.src = "/logo.png";
    } catch { resolve(null); }
  });
  return logoDataUrlPromise;
}
async function preparePdfAssets() { await loadFonts(); loadedLogo = await loadLogo(); }
function setPdfTextColor(doc: PdfDoc, color: PdfColor) { doc.setTextColor(...color); }
function drawBrand(doc: PdfDoc) {
  if (loadedLogo && loadedLogo.width > 0 && loadedLogo.height > 0) {
    const ratio = Math.min(38 / loadedLogo.width, 9.2 / loadedLogo.height);
    const w = loadedLogo.width * ratio, h = loadedLogo.height * ratio;
    doc.addImage(loadedLogo.dataUrl, "PNG", MARGIN, 7 + (9.2 - h) / 2, w, h);
  } else {
    doc.setFont("Roboto", "bold"); doc.setFontSize(14);
    doc.setTextColor(...C.orange); doc.text("VIET", MARGIN, 13.2);
    doc.setTextColor(...C.charcoal); doc.text("CASA", MARGIN + 15, 13.2);
  }
}
function drawPageFrame(doc: PdfDoc, title: string, scope: string, period: string, exportedAt: string, slide: number) {
  doc.setFillColor(...C.backdrop); doc.rect(0, 0, PAGE_W, PAGE_H, "F");
  doc.setFillColor(...C.orange); doc.rect(0, 0, PAGE_W * 0.72, 2, "F");
  doc.setFillColor(...C.slate); doc.rect(PAGE_W * 0.72, 0, PAGE_W * 0.28, 2, "F");
  drawBrand(doc);
  const titleX = MARGIN + 43;
  doc.setFont("Roboto", "bold"); doc.setFontSize(slide === 1 ? 13 : 10.5); setPdfTextColor(doc, C.charcoal);
  const fittedTitle = fitPdfText(doc, title, 213 - titleX - 4); doc.text(fittedTitle, titleX, 13.5);
  const boxX = 213, boxY = 4, boxW = 72, boxH = 15;
  doc.setFillColor(...C.white); doc.setDrawColor(...C.border); doc.setLineWidth(0.3);
  if (boxW > 0 && boxH > 0) doc.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, "FD");
  const metadata: [string, string][] = [["Phạm vi", scope], ["Kỳ", period], ["Xuất", exportedAt]];
  metadata.forEach(([label, value], i) => {
    const y = 8 + i * 4.2; doc.setFont("Roboto", "normal"); doc.setFontSize(5.4); setPdfTextColor(doc, C.fresh); doc.text(label, boxX + 2.5, y);
    doc.setFont("Roboto", "bold"); doc.setFontSize(5.6); setPdfTextColor(doc, C.charcoal);
    doc.text(fitPdfText(doc, value, 42), boxX + boxW - 2.5, y, { align: "right" });
  });
  doc.setDrawColor(...C.border); doc.setLineWidth(0.3); doc.line(MARGIN, 22, PAGE_W - MARGIN, 22);
}
function drawFooter(doc: PdfDoc, page: number, total: number) {
  doc.setDrawColor(...C.border); doc.setLineWidth(0.25); doc.line(MARGIN, 201, PAGE_W - MARGIN, 201);
  doc.setFont("Roboto", "bold"); doc.setFontSize(5.5); setPdfTextColor(doc, C.fresh);
  doc.text("VIETCASA · BÁO CÁO QUẢN TRỊ", MARGIN, 206);
  doc.text(`Slide ${page} / ${total}`, PAGE_W - MARGIN, 206, { align: "right" });
}
function stampFooters(doc: PdfDoc) {
  const total = doc.getNumberOfPages();
  for (let page = 1; page <= total; page++) { doc.setPage(page); drawFooter(doc, page, total); }
}
function drawSignatures(doc: PdfDoc, roles: string[], title: string, scope: string, period: string, exportedAt: string) {
  const finalY = (doc as PdfDocWithTable).lastAutoTable?.finalY;
  if (finalY !== undefined && finalY > 162) {
    doc.addPage();
    drawPageFrame(doc, title, scope, period, exportedAt, 2);
  }
  const gap = roles.length === 3 ? 8 : 14;
  const w = (CONTENT_W - gap * (roles.length - 1)) / roles.length;
  roles.forEach((role, i) => {
    const x = MARGIN + i * (w + gap); doc.setFont("Roboto", "bold"); doc.setFontSize(6.8); setPdfTextColor(doc, C.charcoal);
    doc.text(role, x + w / 2, 172, { align: "center", maxWidth: w });
    doc.setDrawColor(...C.muted); doc.setLineWidth(0.25); doc.line(x + 4, 191, x + w - 4, 191);
  });
}
interface KpiCard { label: string; value: string; note?: string; tone?: "orange" | "slate" | "amber" | "red" | "green"; pill?: string; pillTone?: "green" | "orange" | "neutral" | "amber" | "red"; }
function drawKpiCard(doc: PdfDoc, x: number, y: number, w: number, card: KpiCard) {
  const h = 31; doc.setFillColor(...C.white); doc.setDrawColor(...C.border); doc.setLineWidth(0.3);
  if (w > 0 && h > 0) doc.roundedRect(x, y, w, h, 2, 2, "FD");
  const accent = card.tone === "orange" ? C.orange : card.tone === "amber" ? C.amber : card.tone === "red" ? C.red : card.tone === "green" ? C.green : C.slate;
  doc.setFillColor(...accent); if (w - 2 > 0 && 2 > 0) doc.roundedRect(x + 1, y + 1, w - 2, 2, 0.8, 0.8, "F");
  doc.setFont("Roboto", "bold"); doc.setFontSize(6.1); setPdfTextColor(doc, C.fresh);
  doc.text(fitPdfText(doc, card.label, w - 8), x + 4, y + 9);
  doc.setFont("Roboto", "bold"); doc.setFontSize(12); setPdfTextColor(doc, card.tone === "orange" ? C.orange : card.tone === "amber" ? C.amber : card.tone === "red" ? C.red : card.tone === "green" ? C.green : C.charcoal);
  let val = String(card.value ?? ""); while (doc.getFontSize() > 7 && doc.getTextWidth(val) > w - 8) doc.setFontSize(doc.getFontSize() - 0.5);
  doc.text(fitPdfText(doc, val, w - 8), x + 4, y + 17.5);
  doc.setFont("Roboto", "normal"); doc.setFontSize(5.2); setPdfTextColor(doc, C.fresh); doc.text(fitPdfText(doc, card.note ?? "", w - 8), x + 4, y + 22.3);
  if (card.pill) {
    const pillColors: Record<NonNullable<KpiCard["pillTone"]>, [PdfColor, PdfColor]> = { green: [[220, 252, 231], [21, 128, 61]], orange: [C.softOrange, C.orange], neutral: [[243, 244, 246], C.fresh], amber: [[255, 247, 237], C.amber], red: [[254, 242, 242], C.red] };
    const [bg, fg] = pillColors[card.pillTone ?? "neutral"];
    doc.setFillColor(...bg); if (w - 8 > 0 && 4 > 0) doc.roundedRect(x + 4, y + 25.3, w - 8, 4, 1.5, 1.5, "F");
    doc.setFont("Roboto", "bold"); doc.setFontSize(4.8); setPdfTextColor(doc, fg); doc.text(fitPdfText(doc, card.pill, w - 12), x + w / 2, y + 28.1, { align: "center" });
  }
}
function drawKpiCards(doc: PdfDoc, cards: KpiCard[]) {
  const gap = 3, w = (CONTENT_W - gap * 3) / 4;
  cards.forEach((card, i) => drawKpiCard(doc, MARGIN + i * (w + gap), 25, w, card));
}
function drawInsight(doc: PdfDoc, text: string) {
  const y = 171, h = 17; doc.setFillColor(...C.softOrange); doc.setDrawColor(...C.softOrange); if (CONTENT_W > 0 && h > 0) doc.roundedRect(MARGIN, y, CONTENT_W, h, 2, 2, "F");
  doc.setFillColor(...C.orange); doc.rect(MARGIN, y, 2.2, h, "F"); doc.setFont("Roboto", "bold"); doc.setFontSize(7.1); setPdfTextColor(doc, C.charcoal);
  doc.text(fitPdfText(doc, text, CONTENT_W - 14), MARGIN + 7, y + 10);
}
function drawDonut(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, values: number[], colors: string[], lineWidth: number) {
  ctx.lineWidth = lineWidth; ctx.lineCap = "butt"; ctx.strokeStyle = hexColor(C.border); ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
  const safe = values.map(safeNumber), total = safe.reduce((a, b) => a + b, 0); if (!(total > 0)) return;
  let angle = -Math.PI / 2;
  safe.forEach((value, i) => { if (!(value > 0)) return; const next = angle + value / total * Math.PI * 2; ctx.strokeStyle = colors[i] ?? hexColor(C.border); ctx.beginPath(); ctx.arc(cx, cy, radius, angle, next); ctx.stroke(); angle = next; });
}
function createCanvasChart(widthMm: number, heightMm: number, title: string, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): string {
  const scale = 4, dpr = 3, w = widthMm * scale, h = heightMm * scale;
  const canvas = document.createElement("canvas"); canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext("2d"); if (!ctx) return "";
  ctx.scale(dpr, dpr); ctx.fillStyle = "#FFFFFF"; roundedRect(ctx, 2, 2, w - 4, h - 4, 8); ctx.fill();
  ctx.strokeStyle = hexColor(C.border); ctx.lineWidth = 1; roundedRect(ctx, 2, 2, w - 4, h - 4, 8); ctx.stroke();
  ctx.fillStyle = hexColor(C.charcoal); ctx.font = `700 13px ${chartFontFamily}`; ctx.fillText(fitCanvasText(ctx, title, w - 32), 16, 28);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  draw(ctx, w, h);
  return canvas.toDataURL("image/png");
}
function canvasText(ctx: CanvasRenderingContext2D, text: unknown, x: number, y: number, maxW: number, font = `500 9px ${chartFontFamily}`, color = hexColor(C.charcoal)) {
  ctx.font = font; ctx.fillStyle = color; ctx.fillText(fitCanvasText(ctx, text, maxW), x, y);
}
async function makePdf() {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.addFileToVFS("Roboto-Regular.ttf", ROBOTO_REGULAR_B64); doc.addFileToVFS("Roboto-Bold.ttf", ROBOTO_BOLD_B64);
  doc.addFont("Roboto-Regular.ttf", "Roboto", "normal"); doc.addFont("Roboto-Bold.ttf", "Roboto", "bold");
  await preparePdfAssets();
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
  const employeeHead = ["Nhân viên", "Số phiếu", "DT thuần", "Mục tiêu KPI", "Hoàn thành"];
  const employeeExcelRows = d.perEmp.map((employee) => [
    employee.name,
    String(employee.count),
    formatVND(employee.sales),
    employee.target > 0 ? formatVND(employee.target) : "—",
    employee.target > 0 ? percentLabel(employee.pct) : "—",
  ]);
  const totalExcelRows: string[][] = [[
    "Tổng DT thuần Nhân viên",
    String(employeeCount),
    formatVND(employeeNet),
    formatVND(employeeTarget),
    employeeTarget > 0 ? percentLabel(employeeNet / employeeTarget * 100) : "—",
  ]];
  if (hasDirectCompanyNet) {
    totalExcelRows.push(["DT thuần trực tiếp Công ty", "—", formatVND(directCompanyNet), "—", "—"]);
    totalExcelRows.push(["TỔNG DT THUẦN CÔNG TY", String(d.count), formatVND(d.net), d.target > 0 ? formatVND(d.target) : "—", d.target > 0 ? percentLabel(d.pct) : "—"]);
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
      ["Hoàn thành KPI", d.target > 0 ? `${percentLabel(d.pct)} (${d.pct >= 100 ? "Đạt KPI" : "Chưa đạt"}) · Mục tiêu ${formatVND(d.target)}` : "— · Chưa đặt KPI"],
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
  const netGrossRatio = d.gross > 0 ? d.net / d.gross * 100 : 0;
  const { doc, autoTable } = await makePdf();
  const title = "BÁO CÁO KẾT QUẢ KINH DOANH";
  drawPageFrame(doc,title,d.scopeLabel,d.periodLabel,exportedAt,1);
  const pct=d.target>0?safeNumber(d.pct):0, gap=3, chartY=60, chartH=107;
  const widths: [number,number,number]=[113,75,79];
  drawKpiCards(doc,[
    {label:"DT thuần Công ty",value:formatVND(d.net),note:"Nhân viên + trực tiếp Công ty",tone:"orange"},
    {label:"Tổng doanh số gốc",value:formatVND(d.gross),note:"Doanh số gốc",tone:"slate",pill:"Thực thu "+formatPercent(netGrossRatio),pillTone:"neutral"},
    {label:"Số phiếu doanh số",value:safeNumber(d.count).toLocaleString("vi-VN"),note:"Số phiếu trong kỳ",tone:"slate",...(d.count>0?{pill:"TB / phiếu "+formatVND(d.net/d.count),pillTone:"neutral" as const}:{})},
    {label:"Hoàn thành KPI",value:d.target>0?formatPercent(pct):"—",note:d.target>0?"Mục tiêu "+formatVND(d.target):"Chưa đặt mục tiêu",tone:"slate",pill:d.target<=0?"CHƯA ĐẶT KPI":pct>=100?"ĐẠT KPI":"CHƯA ĐẠT",pillTone:d.target<=0?"neutral":pct>=100?"green":"orange"}
  ]);
  const emps=[...d.perEmp].sort((a,b)=>safeNumber(b.sales)-safeNumber(a.sales)).slice(0,7);
  let img=createCanvasChart(widths[0],chartH,"Hiệu suất & KPI theo nhân viên",(ctx,w,hh)=>{
    const topY=58,base=336,plotH=base-topY,slot=(w-28)/Math.max(1,emps.length),max=Math.max(1,...emps.flatMap(e=>[safeNumber(e.sales),safeNumber(e.target)]));
    if(!emps.length){canvasText(ctx,"Không có dữ liệu nhân viên trong kỳ",16,100,w-32);return;}
    ctx.textAlign="center";
    emps.forEach((e,i)=>{const x=14+slot*(i+.5),bw=Math.min(12,slot*.28),sh=safeNumber(e.sales)/max*plotH,th=safeNumber(e.target)/max*plotH;
      if(e.target>0&&th>0){ctx.strokeStyle=hexColor(C.orange);ctx.setLineDash([3,2]);roundedRect(ctx,x-bw,base-th,bw,th,3);ctx.stroke();ctx.setLineDash([]);}
      if(sh>0){ctx.fillStyle=hexColor(e.target>0&&e.pct>=100?C.green:C.slate);roundedRect(ctx,x,base-sh,bw,sh,3);ctx.fill();}
      canvasText(ctx,formatCompactVND(e.sales),x,Math.max(52,base-sh-7),slot-2,"700 8px "+chartFontFamily);
      ctx.font="500 8px "+chartFontFamily;const names=wrapCanvasText(ctx,e.name,slot-3,2);
      names.forEach((t,j)=>canvasText(ctx,t,x,base+(j===0?15:27),slot-3,"500 8px "+chartFontFamily,hexColor(C.slate)));
      const py=base+36,pw=Math.min(slot-4,34),pillH=18;ctx.fillStyle=e.target<=0?"#F3F4F6":e.pct>=100?"#DCFCE7":"#FFF4ED";roundedRect(ctx,x-pw/2,py,pw,pillH,8);
      ctx.fill();canvasText(ctx,e.target>0?formatPercent(e.pct):"—",x,py+12,pw-3,"700 8px "+chartFontFamily,hexColor(e.target<=0?C.muted:e.pct>=100?C.green:C.orange));
    });
    ctx.textAlign="left";ctx.fillStyle=hexColor(C.slate);roundedRect(ctx,16,hh-29,9,7,3);ctx.fill();canvasText(ctx,"Thực hiện",31,hh-22,75,"500 8.5px "+chartFontFamily,hexColor(C.slate));
    ctx.strokeStyle=hexColor(C.orange);ctx.lineWidth=1.4;ctx.setLineDash([4,3]);ctx.strokeRect(128,hh-29,9,7);ctx.setLineDash([]);canvasText(ctx,"KPI",143,hh-22,50,"500 8.5px "+chartFontFamily,hexColor(C.slate));
  });
  if(img)doc.addImage(img,"PNG",MARGIN,chartY,widths[0],chartH);
  img=createCanvasChart(widths[1],chartH,"Cơ cấu doanh thu thuần",(ctx,w)=>{
    const a=safeNumber(employeeNet),b=safeNumber(directCompanyNet),sum=a+b,cx=w/2,cy=148;drawDonut(ctx,cx,cy,66,[a,b],[hexColor(C.slate),hexColor(C.orange)],22);
    ctx.textAlign="center";canvasText(ctx,formatCompactVND(d.net),cx,cy-1,180,"700 17px "+chartFontFamily);canvasText(ctx,"DT thuần CTY",cx,cy+16,180,"400 9px "+chartFontFamily,hexColor(C.fresh));ctx.textAlign="left";
    [[C.slate,"DT thuần Nhân viên",formatVND(a)+" · "+formatPercent(sum?a/sum*100:0),280],[C.orange,"DT thuần trực tiếp CTY",formatVND(b)+" · "+formatPercent(sum?b/sum*100:0),330]].forEach(([c,label,value,yy])=>{ctx.fillStyle=hexColor(c as PdfColor);roundedRect(ctx,18,Number(yy)-8,8,8,3);ctx.fill();canvasText(ctx,label,34,Number(yy),w-50,"700 10px "+chartFontFamily);canvasText(ctx,value,34,Number(yy)+14,w-50,"400 9px "+chartFontFamily,hexColor(C.slate));});
  });
  if(img)doc.addImage(img,"PNG",MARGIN+widths[0]+gap,chartY,widths[1],chartH);
  img=createCanvasChart(widths[2],chartH,"KPI & thực thu",(ctx,w)=>{
    const x=w/2,y=118;drawDonut(ctx,x,y,54,[d.target>0?pct:0,d.target>0?Math.max(0,100-pct):100],[hexColor(pct>=100?C.green:C.orange),hexColor(C.border)],13);
    ctx.textAlign="center";canvasText(ctx,d.target>0?formatPercent(pct):"—",x,y+6,150,"700 22px "+chartFontFamily);
    canvasText(ctx,d.target>0?"Mục tiêu "+formatCompactVND(d.target):"Chưa đặt mục tiêu",x,200,w-20,"400 9.5px "+chartFontFamily,hexColor(C.fresh));
    const l=22,t=256,bw=w-44,ratio=safeNumber(d.gross)?Math.min(1,safeNumber(d.net)/safeNumber(d.gross)):0;ctx.textAlign="left";
    canvasText(ctx,"Tỷ lệ thực thu",l,t-10,bw,"500 9.5px "+chartFontFamily,hexColor(C.slate));ctx.fillStyle="#F3F4F6";roundedRect(ctx,l,t,bw,16,8);ctx.fill();ctx.fillStyle=hexColor(C.orange);roundedRect(ctx,l,t,bw*ratio,16,8);ctx.fill();
    canvasText(ctx,"DT thuần CTY  "+formatCompactVND(d.net),l,t+34,bw,"700 9.5px "+chartFontFamily);canvasText(ctx,"Doanh số gốc  "+formatCompactVND(d.gross),l,t+54,bw,"400 9.5px "+chartFontFamily,hexColor(C.fresh));canvasText(ctx,"Chênh lệch  "+formatCompactVND(Math.max(0,d.gross-d.net)),l,t+74,bw,"400 9.5px "+chartFontFamily,hexColor(C.slate));
  });
  if(img)doc.addImage(img,"PNG",MARGIN+widths[0]+widths[1]+gap*2,chartY,widths[2],chartH);
  const met=d.perEmp.filter(e=>e.target>0&&e.pct>=100).length,leader=emps[0];
  drawInsight(doc,"Điểm nhấn: "+(leader?leader.name+" dẫn đầu với "+formatCompactVND(leader.sales)+" ("+formatPercent(d.net>0?leader.sales/d.net*100:0)+")":"chưa có doanh số nhân viên")+" · "+met+"/"+d.perEmp.length+" nhân viên đạt KPI · Khoảng cách mục tiêu: "+formatVND(Math.max(0,d.target-d.net))+".");
  doc.addPage();
  const body:string[][]=[],kinds:string[]=[];
  d.perEmp.forEach(e=>{body.push([e.name,safeNumber(e.count).toLocaleString("vi-VN"),formatVND(e.sales),formatPercent(d.net>0?e.sales/d.net*100:0),e.target>0?formatVND(e.target):"—",e.target>0?formatPercent(e.pct):"—"]);kinds.push("emp");});
  body.push(["Tổng DT thuần Nhân viên",employeeCount.toLocaleString("vi-VN"),formatVND(employeeNet),formatPercent(d.net>0?employeeNet/d.net*100:0),formatVND(employeeTarget),employeeTarget>0?formatPercent(employeeTotalPct):"—"]);kinds.push("employee-total");
  if(hasDirectCompanyNet){body.push(["DT thuần trực tiếp Công ty","—",formatVND(directCompanyNet),formatPercent(d.net>0?directCompanyNet/d.net*100:0),"—","—"]);kinds.push("direct-total");}
  body.push(["TỔNG DT THUẦN CÔNG TY",safeNumber(d.count).toLocaleString("vi-VN"),formatVND(d.net),"100,0%",d.target>0?formatVND(d.target):"—",d.target>0?formatPercent(d.pct):"—"]);kinds.push("company-total");
  autoTable(doc,{head:[["Nhân viên","Số phiếu","DT thuần NV","Tỷ trọng CTY","Mục tiêu KPI","Hoàn thành"]],body,tableWidth:CONTENT_W,margin:{left:MARGIN,right:MARGIN,top:28,bottom:16},
    styles:{font:"Roboto",fontSize:7,textColor:C.charcoal,lineColor:C.border,lineWidth:.2,cellPadding:2,valign:"middle",overflow:"linebreak",minCellHeight:7},
    headStyles:{font:"Roboto",fontStyle:"bold",fillColor:C.charcoal,textColor:C.white,minCellHeight:9,halign:"right"},
    columnStyles:{0:{cellWidth:83,halign:"left"},1:{cellWidth:24,halign:"right"},2:{cellWidth:46,halign:"right"},3:{cellWidth:28,halign:"right"},4:{cellWidth:46,halign:"right"},5:{cellWidth:46,halign:"right"}},
    willDrawPage:(hook)=>drawPageFrame(doc,title,d.scopeLabel,d.periodLabel,exportedAt,hook.pageNumber),
    didParseCell:hook=>{if(hook.section==="head"&&hook.column.index===0)hook.cell.styles.halign="left";if(hook.section!=="body")return;const k=kinds[hook.row.index];if(k==="employee-total"){hook.cell.styles.fillColor=[244,244,245];hook.cell.styles.fontStyle="bold";}else if(k==="direct-total"){hook.cell.styles.fillColor=C.softOrange;hook.cell.styles.fontStyle="bold";}else if(k==="company-total"){hook.cell.styles.fillColor=[244,244,245];hook.cell.styles.fontStyle="bold";}},
    didDrawCell:hook=>{if(hook.section!=="body")return;if(kinds[hook.row.index]==="company-total"&&hook.column.index===0){doc.setDrawColor(...C.orange);doc.setLineWidth(.9);doc.line(MARGIN,hook.cell.y,MARGIN+CONTENT_W,hook.cell.y);}
      if(hook.column.index===5&&hook.row.index<d.perEmp.length){const emp=d.perEmp[hook.row.index];if(emp&&emp.target>0&&Number.isFinite(emp.pct)){const x=hook.cell.x+3,y=hook.cell.y+hook.cell.height-2.2,w=Math.max(0,hook.cell.width-6),fill=w*Math.min(1,Math.max(0,emp.pct/100));doc.setFillColor(...C.border);if(w>0)doc.roundedRect(x,y,w,1.1,.5,.5,"F");if(fill>0){doc.setFillColor(...(emp.pct>=100?C.green:C.orange));doc.roundedRect(x,y,fill,1.1,.5,.5,"F");}}}
    }});
  doc.setPage(doc.getNumberOfPages());drawSignatures(doc,["Người lập biểu","Ban Giám Đốc"],title,d.scopeLabel,d.periodLabel,exportedAt);stampFooters(doc);doc.save("Bao-cao-doanh-so-"+stamp()+".pdf");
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
  customerDeposits: CustomerDeposit[];
  depositAllocations: DepositAllocation[];
  records: SalesRecord[];
  empMap: ReadonlyMap<string, Employee>;
}

export async function exportDebtReport(format: ExportFormat, d: DebtReportData) {
  const head = ["Nhân viên", "Khách hàng / Công trình", "Công nợ mới", "Sắp đến hạn", "Quá hạn", "Tổng"];
  const reportGroups = d.groups.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, fresh: safeNumber(r.fresh), soon: safeNumber(r.soon), overdue: safeNumber(r.overdue) })).filter((r) => safeNumber(r.fresh + r.soon + r.overdue) > 0) })).filter((g) => g.rows.length > 0);
  const debtTotals = reportGroups.reduce((a, g) => { g.rows.forEach((r) => { a.fresh = safeNumber(a.fresh + safeNumber(r.fresh)); a.soon = safeNumber(a.soon + safeNumber(r.soon)); a.overdue = safeNumber(a.overdue + safeNumber(r.overdue)); }); return a; }, { fresh: 0, soon: 0, overdue: 0 });
  const debt = safeNumber(debtTotals.fresh + debtTotals.soon + debtTotals.overdue);
  const pct = (v: number) => debt > 0 ? v / debt * 100 : 0;
  const depositRows = d.customerDeposits.map((deposit) => {
    const linkedAllocations = d.depositAllocations.filter((allocation) => allocation.deposit_id === deposit.id);
    const linkedRecords = linkedAllocations
      .map((allocation) => d.records.find((record) => record.id === allocation.sales_record_id))
      .filter((record): record is SalesRecord => Boolean(record));
    const amount = safeNumber(deposit.amount);
    const refunded = safeNumber(deposit.refunded_amount);
    const allocated = linkedAllocations.reduce((sum, allocation) => sum + safeNumber(allocation.applied_amount), 0);
    const available = amount - refunded - allocated;
    const staffName = (deposit.staff_id ? d.empMap.get(deposit.staff_id)?.full_name : undefined)
      ?? linkedRecords.map((record) => d.empMap.get(record.employee_id)?.full_name).find(Boolean)
      ?? "—";
    const vouchers = [...new Set(linkedRecords.map((record) => record.voucher_no?.trim()).filter(Boolean))];
    const note = deposit.note?.trim() ?? "";
    return {
      customer: deposit.customer_name?.trim() || "Khách hàng chưa đặt tên",
      project: deposit.project_name?.trim() ?? "",
      staffName,
      amount,
      refunded,
      allocated,
      available,
      usedPct: amount > 0 ? allocated / amount * 100 : 0,
      status: [vouchers.join(", "), note].filter(Boolean).join(" — ") || "Chưa liên kết phiếu",
    };
  }).sort((a, b) => b.available - a.available || b.amount - a.amount);
  const depositTotals = depositRows.reduce((totals, row) => ({
    amount: totals.amount + row.amount,
    held: totals.held + row.amount - row.refunded,
    refunded: totals.refunded + row.refunded,
    allocated: totals.allocated + row.allocated,
    available: totals.available + row.available,
  }), { amount: 0, held: 0, refunded: 0, allocated: 0, available: 0 });
  const rows: string[][] = [];
  for (const g of reportGroups) {
    g.rows.forEach((r, i) => {
      rows.push([i === 0 ? g.employee : "", r.customer, formatVND(safeNumber(r.fresh)), formatVND(safeNumber(r.soon)), formatVND(safeNumber(r.overdue)), formatVND(safeNumber(r.fresh + r.soon + r.overdue))]);
    });
  }
  // Dòng "Tổng" cuối bảng: cộng dồn theo chiều dọc cho mọi cột số tiền.
  const totals = reportGroups.reduce(
    (acc, g) => {
      for (const r of g.rows) {
        acc.fresh = safeNumber(acc.fresh + safeNumber(r.fresh));
        acc.soon = safeNumber(acc.soon + safeNumber(r.soon));
        acc.overdue = safeNumber(acc.overdue + safeNumber(r.overdue));
      }
      return acc;
    },
    { fresh: 0, soon: 0, overdue: 0 },
  );
  rows.push(["Tổng", "", formatVND(safeNumber(totals.fresh)), formatVND(safeNumber(totals.soon)), formatVND(safeNumber(totals.overdue)), formatVND(safeNumber(totals.fresh + totals.soon + totals.overdue))]);
  const summary: [string, string][] = [
    ["Phạm vi", d.scopeLabel],
    ["Kỳ báo cáo", d.periodLabel],
    ["Tổng công nợ phải thu", formatVND(debt)],
    ["Sắp đến hạn (<7 ngày)", formatVND(safeNumber(debtTotals.soon))],
    ["Quá hạn", formatVND(safeNumber(debtTotals.overdue))],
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
  const exportedAt = new Intl.DateTimeFormat("vi-VN",{dateStyle:"short",timeStyle:"short"}).format(new Date());
  const {doc,autoTable}=await makePdf(),title="BÁO CÁO CÔNG NỢ PHẢI THU";
  drawPageFrame(doc,title,d.scopeLabel,d.periodLabel,exportedAt,1);
  drawKpiCards(doc,[
    {label:"Tổng công nợ phải thu",value:formatVND(debt),note:"Số dư theo phạm vi báo cáo",tone:"orange"},
    {label:"Công nợ mới",value:formatVND(debtTotals.fresh),note:"Trong hạn",tone:"slate",pill:formatPercent(pct(debtTotals.fresh))+" tổng nợ",pillTone:"neutral"},
    {label:"Sắp đến hạn (<7 ngày)",value:formatVND(safeNumber(debtTotals.soon)),note:"Cần ưu tiên theo dõi",tone:"amber",pill:formatPercent(pct(safeNumber(debtTotals.soon)))+" tổng nợ",pillTone:"amber"},
    {label:"Quá hạn",value:formatVND(safeNumber(debtTotals.overdue)),note:"Cần xử lý thu hồi",tone:"red",pill:formatPercent(pct(safeNumber(debtTotals.overdue)))+" tổng nợ",pillTone:"red"}
  ]);
  const chartY=60,chartH=107,gap=3;
  const widths: [number,number,number]=[105,70,92];
  const empAging=reportGroups.map(g=>{const x=g.rows.reduce((a,r)=>({fresh:a.fresh+safeNumber(r.fresh),soon:a.soon+safeNumber(r.soon),overdue:a.overdue+safeNumber(r.overdue)}),{fresh:0,soon:0,overdue:0});return {name:g.employee,...x,total:x.fresh+x.soon+x.overdue};}).sort((a,b)=>b.total-a.total);
  const customers=new Map<string,number>();reportGroups.forEach(g=>g.rows.forEach(r=>{const n=String(r.customer??"").trim()||"Khách hàng chưa đặt tên";customers.set(n,safeNumber((customers.get(n)||0)+safeNumber(r.overdue)));}));
  const top=Array.from(customers,([customer,overdue])=>({customer,overdue})).filter(x=>x.overdue>0).sort((a,b)=>b.overdue-a.overdue).slice(0,5);
  let img=createCanvasChart(widths[0],chartH,"Tuổi nợ theo nhân viên",(ctx,w,h)=>{
    const list=empAging.slice(0,8),topY=58,base=342,plotH=base-topY,slot=(w-28)/Math.max(1,list.length),max=Math.max(1,...list.map(e=>e.total));
    if(!list.length){canvasText(ctx,"Không có dữ liệu công nợ",16,100,w-32);return;}
    ctx.textAlign="center";
    list.forEach((e,i)=>{const x=14+slot*(i+.5),bw=Math.min(19,slot*.58),totalH=e.total/max*plotH;let y=base;
      [[e.fresh,C.fresh],[e.soon,C.amber],[e.overdue,C.red]].forEach(([v,c])=>{const sh=safeNumber(v)/max*plotH;if(sh>0){y-=sh;ctx.fillStyle=hexColor(c as PdfColor);roundedRect(ctx,x-bw/2,y,bw,sh,3);ctx.fill();}});
      canvasText(ctx,formatCompactVND(e.total),x,Math.max(52,base-totalH-6),slot,"700 7.5px "+chartFontFamily);
      ctx.font="500 8px "+chartFontFamily;const names=wrapCanvasText(ctx,e.name,slot,2);
      names.forEach((t,j)=>canvasText(ctx,t,x,base+(j===0?14:26),slot,"500 8px "+chartFontFamily,hexColor(C.slate)));
    });
    ctx.textAlign="left";[["Mới",C.fresh],["Sắp đến hạn",C.amber],["Quá hạn",C.red]].forEach(([t,c],i)=>{const x=14+i*122;ctx.fillStyle=hexColor(c as PdfColor);roundedRect(ctx,x,h-22,9,7,3);ctx.fill();canvasText(ctx,t,x+15,h-14,100,"500 8.5px "+chartFontFamily,hexColor(C.slate));});
  });
  if(img)doc.addImage(img,"PNG",MARGIN,chartY,widths[0],chartH);
  img=createCanvasChart(widths[1],chartH,"Cơ cấu công nợ",(ctx,w)=>{
    const vals=[debtTotals.fresh,debtTotals.soon,debtTotals.overdue],sum=vals.reduce((a,b)=>a+b,0),cx=w/2,cy=142;
    drawDonut(ctx,cx,cy,60,vals,[hexColor(C.fresh),hexColor(C.amber),hexColor(C.red)],22);ctx.textAlign="center";canvasText(ctx,formatPercent(sum?vals[2]!/sum*100:0),cx,cy-1,150,"700 18px "+chartFontFamily);canvasText(ctx,"quá hạn",cx,cy+16,150,"400 9px "+chartFontFamily,hexColor(C.fresh));
    const names=["Mới","Sắp đến hạn","Quá hạn"],colors=[C.fresh,C.amber,C.red],positions=[266,312,358];ctx.textAlign="left";
    names.forEach((n,i)=>{const yy=positions[i]??266,amount=vals[i]??0;ctx.fillStyle=hexColor(colors[i]??C.border);roundedRect(ctx,16,yy-8,8,8,3);ctx.fill();canvasText(ctx,n,32,yy,w-44,"700 10px "+chartFontFamily);canvasText(ctx,formatVND(amount)+" · "+formatPercent(sum?amount/sum*100:0),32,yy+14,w-44,"400 9px "+chartFontFamily,hexColor(C.slate));});
  });
  if(img)doc.addImage(img,"PNG",MARGIN+widths[0]+gap,chartY,widths[1],chartH);
  img=createCanvasChart(widths[2],chartH,"Top 5 khách hàng quá hạn",(ctx,w,h)=>{
    if(!top.length){canvasText(ctx,"Không có khoản quá hạn",16,55,w-32);return;}
    const max=Math.max(1,...top.map(x=>x.overdue)),startY=48,rowH=Math.min(72,(h-60)/Math.max(1,top.length));
    top.forEach((item,i)=>{const yy=startY+i*rowH,label=shortenCustomerForChart(item.customer);ctx.textAlign="left";canvasText(ctx,label,14,yy+10,w-28,"700 9.5px "+chartFontFamily);
      const barW=w-30,barY=yy+17;ctx.fillStyle="#F3F4F6";roundedRect(ctx,14,barY,barW,11,5.5);ctx.fill();const fillW=barW*item.overdue/max;if(fillW>0){ctx.fillStyle=hexColor(C.red);roundedRect(ctx,14,barY,fillW,11,5.5);ctx.fill();}
      ctx.textAlign="left";canvasText(ctx,formatVND(item.overdue),14,yy+44,w-150,"700 8.5px "+chartFontFamily,hexColor(C.red));
      ctx.textAlign="right";canvasText(ctx,formatPercent(debtTotals.overdue>0?item.overdue/debtTotals.overdue*100:0)+" tổng quá hạn",w-16,yy+44,132,"400 8px "+chartFontFamily,hexColor(C.slate));
    });
  });
  if(img)doc.addImage(img,"PNG",MARGIN+widths[0]+widths[1]+gap*2,chartY,widths[2],chartH);
  const totalEmp=empAging.reduce((a,e)=>a+e.total,0),largestEmp=empAging[0],largestCustomer=top[0];
  drawInsight(doc,"Điểm nhấn: "+(largestCustomer?shortenCustomerForChart(largestCustomer.customer)+" chiếm "+formatPercent(debtTotals.overdue>0?largestCustomer.overdue/debtTotals.overdue*100:0)+" nợ quá hạn":"không có khoản quá hạn")+" · "+(largestEmp?largestEmp.name+" đang nắm "+formatPercent(totalEmp?largestEmp.total/totalEmp*100:0)+" tổng công nợ":"chưa có công nợ")+"");
  doc.setFont("Roboto", "normal"); doc.setFontSize(6.4); setPdfTextColor(doc, C.slate);
  doc.setFillColor(...C.white); doc.setDrawColor(...C.border); doc.setLineWidth(0.25); doc.roundedRect(MARGIN, 190, CONTENT_W, 7, 1.5, 1.5, "FD");
  doc.text(`Tiền cọc đang giữ: ${formatVND(depositTotals.held)} · Khả dụng: ${formatVND(depositTotals.available)} (xem trang cuối)`, MARGIN + 4, 194.6);
  doc.addPage();
  type DebtRowMeta={kind:"group"|"detail"|"subtotal"|"grand";amounts:number[]};
  const body:(string|{content:string;colSpan:number})[][]=[],meta:DebtRowMeta[]=[];
  const share=(value:number)=>debt>0?formatPercent(value/debt*100):"—";
  reportGroups.forEach(g=>{
    body.push([{content:"NHÂN VIÊN · "+g.employee,colSpan:6}]);meta.push({kind:"group",amounts:[]});
    const sum=g.rows.reduce((a,r)=>({fresh:safeNumber(a.fresh+safeNumber(r.fresh)),soon:safeNumber(a.soon+safeNumber(r.soon)),overdue:safeNumber(a.overdue+safeNumber(r.overdue))}),{fresh:0,soon:0,overdue:0});
    g.rows.forEach(r=>{const total=safeNumber(safeNumber(r.fresh)+safeNumber(r.soon)+safeNumber(r.overdue));if(total<=0)return;body.push([r.customer,formatVND(r.fresh),formatVND(r.soon),formatVND(r.overdue),formatVND(total),share(total)]);meta.push({kind:"detail",amounts:[safeNumber(r.fresh),safeNumber(r.soon),safeNumber(r.overdue),total]});});
    const subtotal=safeNumber(sum.fresh+sum.soon+sum.overdue);body.push([{content:"Cộng — "+g.employee,colSpan:1},formatVND(safeNumber(sum.fresh)),formatVND(safeNumber(sum.soon)),formatVND(safeNumber(sum.overdue)),formatVND(subtotal),share(subtotal)]);meta.push({kind:"subtotal",amounts:[sum.fresh,sum.soon,sum.overdue,subtotal]});
  });
  body.push([{content:"TỔNG CỘNG",colSpan:1},formatVND(debtTotals.fresh),formatVND(debtTotals.soon),formatVND(debtTotals.overdue),formatVND(debt),debt>0?formatPercent(100):"—"]);meta.push({kind:"grand",amounts:[safeNumber(debtTotals.fresh),safeNumber(debtTotals.soon),safeNumber(debtTotals.overdue),debt]});
  autoTable(doc,{head:[["Khách hàng / Công trình","Công nợ mới","Sắp đến hạn","Quá hạn","Tổng cộng","% Tỷ trọng"]],body,tableWidth:CONTENT_W,margin:{left:MARGIN,right:MARGIN,top:28,bottom:16},rowPageBreak:"avoid",
    styles:{font:"Roboto",fontSize:6.8,textColor:C.charcoal,lineColor:C.border,lineWidth:.2,cellPadding:1.8,valign:"middle",overflow:"linebreak",minCellHeight:7},
    headStyles:{font:"Roboto",fontStyle:"bold",fillColor:C.charcoal,textColor:C.white,minCellHeight:9,halign:"right"},
    columnStyles:{0:{cellWidth:113,halign:"left"},1:{cellWidth:34,halign:"right"},2:{cellWidth:34,halign:"right"},3:{cellWidth:34,halign:"right"},4:{cellWidth:36,halign:"right"},5:{cellWidth:22,halign:"right"}},
    willDrawPage:(hook)=>drawPageFrame(doc,title,d.scopeLabel,d.periodLabel,exportedAt,hook.pageNumber),
    didParseCell:hook=>{
      if(hook.section==="head"&&hook.column.index===0)hook.cell.styles.halign="left";
      if(hook.section!=="body")return;const m=meta[hook.row.index];if(!m)return;
      if(m.kind==="group"){hook.cell.styles.fillColor=[244,244,245];hook.cell.styles.fontStyle="bold";hook.cell.styles.halign="left";}
      if(m.kind==="subtotal"){hook.cell.styles.fillColor=[250,250,250];hook.cell.styles.fontStyle="bold";}
      if(m.kind==="grand"){hook.cell.styles.fillColor=[244,244,245];hook.cell.styles.fontStyle="bold";}
      if(hook.column.index>=1&&hook.column.index<=4){const n=m.amounts[hook.column.index-1];if(n===0)hook.cell.styles.textColor=C.muted;else if(hook.column.index===2)hook.cell.styles.textColor=C.amber;else if(hook.column.index===3){hook.cell.styles.textColor=C.red;hook.cell.styles.fontStyle="bold";}}
    },
    didDrawCell:hook=>{if(hook.section==="body"&&meta[hook.row.index]?.kind==="group"&&hook.column.index===0){doc.setDrawColor(...C.orange);doc.setLineWidth(1);doc.line(hook.cell.x,hook.cell.y,hook.cell.x,hook.cell.y+hook.cell.height);}}
  });
  const depositTitle = "BÁO CÁO QUẢN LÝ TIỀN CỌC KHÁCH HÀNG";
  doc.addPage();
  drawPageFrame(doc, depositTitle, d.scopeLabel, d.periodLabel, exportedAt, doc.getNumberOfPages());
  const heldPct = depositTotals.amount > 0 ? depositTotals.allocated / depositTotals.amount * 100 : 0;
  drawKpiCards(doc, [
    { label: "Tổng tiền cọc đã nhận", value: formatVND(depositTotals.amount), note: "Tổng trước hoàn & cấn trừ", tone: "slate" },
    { label: "Đã phân bổ / cấn trừ", value: formatVND(depositTotals.allocated), note: "Tỷ lệ trên tổng tiền cọc", tone: "orange", pill: formatPercent(heldPct) + " tổng cọc", pillTone: "orange" },
    { label: "Đã hoàn khách", value: formatVND(depositTotals.refunded), note: "Tổng tiền đã hoàn", tone: "slate" },
    { label: "Số dư cọc khả dụng", value: formatVND(depositTotals.available), note: "Chưa phân bổ / cấn trừ", tone: "green" },
  ]);

  type DepositMeta = { kind: "detail" | "empty" | "total"; customer?: string; project?: string; amounts?: number[] };
  const depositBody: (string | { content: string; colSpan: number })[][] = [];
  const depositMeta: DepositMeta[] = [];
  if (depositRows.length === 0) {
    depositBody.push([{ content: "Không có khoản tiền cọc nào trong phạm vi báo cáo.", colSpan: 8 }]);
    depositMeta.push({ kind: "empty" });
  } else {
    depositRows.forEach((row) => {
      depositBody.push([row.customer, row.staffName, formatVND(row.amount), formatVND(row.refunded), formatVND(row.allocated), formatVND(row.available), formatPercent(row.usedPct), row.status]);
      depositMeta.push({ kind: "detail", customer: row.customer, project: row.project, amounts: [row.amount, row.refunded, row.allocated, row.available] });
    });
  }
  depositBody.push(["TỔNG CỘNG", "", formatVND(depositTotals.amount), formatVND(depositTotals.refunded), formatVND(depositTotals.allocated), formatVND(depositTotals.available), formatPercent(depositTotals.amount > 0 ? depositTotals.allocated / depositTotals.amount * 100 : 0), ""]);
  depositMeta.push({ kind: "total", amounts: [depositTotals.amount, depositTotals.refunded, depositTotals.allocated, depositTotals.available] });
  const depositStartPage = doc.getNumberOfPages();
  autoTable(doc, {
    head: [["Khách hàng / Công trình", "NV phụ trách", "Tổng tiền cọc", "Đã hoàn", "Đã phân bổ", "Số dư khả dụng", "Tỷ lệ đã dùng", "Phiếu liên kết / Trạng thái"]],
    body: depositBody,
    tableWidth: CONTENT_W,
    margin: { left: MARGIN, right: MARGIN, top: 62, bottom: 29 },
    rowPageBreak: "avoid",
    styles: { font: "Roboto", fontSize: 5.8, textColor: C.charcoal, lineColor: C.border, lineWidth: 0.2, cellPadding: 1.7, valign: "middle", overflow: "linebreak", minCellHeight: 10 },
    headStyles: { font: "Roboto", fontStyle: "bold", fontSize: 5.8, fillColor: C.charcoal, textColor: C.white, minCellHeight: 9, halign: "right" },
    columnStyles: {
      0: { cellWidth: 56, halign: "left" }, 1: { cellWidth: 27, halign: "left" },
      2: { cellWidth: 31, halign: "right" }, 3: { cellWidth: 25, halign: "right" },
      4: { cellWidth: 28, halign: "right" }, 5: { cellWidth: 31, halign: "right" },
      6: { cellWidth: 20, halign: "right" }, 7: { cellWidth: 55, halign: "left" },
    },
    willDrawPage: (hook) => {
      if (hook.pageNumber > depositStartPage) drawPageFrame(doc, depositTitle, d.scopeLabel, d.periodLabel, exportedAt, hook.pageNumber);
    },
    didParseCell: (hook) => {
      if (hook.section === "head" && (hook.column.index < 2 || hook.column.index === 7)) hook.cell.styles.halign = "left";
      if (hook.section !== "body") return;
      const meta = depositMeta[hook.row.index];
      if (!meta) return;
      if (meta.kind === "total") { hook.cell.styles.fillColor = [244, 244, 245]; hook.cell.styles.fontStyle = "bold"; }
      if (meta.kind === "empty") { hook.cell.styles.halign = "center"; hook.cell.styles.textColor = C.fresh; }
      if (meta.kind === "detail" && hook.column.index === 0) hook.cell.text = [""];
      if (hook.column.index >= 2 && hook.column.index <= 5) {
        if (meta.amounts?.[hook.column.index - 2] === 0) hook.cell.styles.textColor = C.muted;
        if (hook.column.index === 5) hook.cell.styles.fontStyle = "bold";
      }
    },
    didDrawCell: (hook) => {
      const meta = depositMeta[hook.row.index];
      if (hook.section !== "body" || meta?.kind !== "detail" || hook.column.index !== 0) return;
      const x = hook.cell.x + 1.7, y = hook.cell.y;
      doc.setFont("Roboto", "bold"); doc.setFontSize(5.8); setPdfTextColor(doc, C.charcoal);
      doc.text(fitPdfText(doc, meta.customer ?? "", hook.cell.width - 3.4), x, y + 4.1);
      doc.setFont("Roboto", "normal"); doc.setFontSize(5.1); setPdfTextColor(doc, C.fresh);
      doc.text(fitPdfText(doc, meta.project || "—", hook.cell.width - 3.4), x, y + 7.6);
    },
  });

  let depositFinalY = (doc as PdfDocWithTable).lastAutoTable?.finalY ?? 62;
  if (depositFinalY > 161) {
    doc.addPage();
    drawPageFrame(doc, depositTitle, d.scopeLabel, d.periodLabel, exportedAt, doc.getNumberOfPages());
    depositFinalY = 32;
  }
  doc.setFont("Roboto", "normal"); doc.setFontSize(6); setPdfTextColor(doc, C.fresh);
  doc.text("Tiền cọc được theo dõi riêng với công nợ phải thu và chỉ giảm công nợ khi được phân bổ / cấn trừ.", MARGIN, depositFinalY + 6);
  const roles = ["Người lập biểu", "Kế toán công nợ", "Ban Giám Đốc"];
  const signatureGap = 8, signatureW = (CONTENT_W - signatureGap * (roles.length - 1)) / roles.length;
  roles.forEach((role, index) => {
    const x = MARGIN + index * (signatureW + signatureGap);
    doc.setFont("Roboto", "bold"); doc.setFontSize(6.8); setPdfTextColor(doc, C.charcoal);
    doc.text(role, x + signatureW / 2, 172, { align: "center", maxWidth: signatureW });
    doc.setDrawColor(...C.muted); doc.setLineWidth(0.25); doc.line(x + 4, 191, x + signatureW - 4, 191);
  });
  stampFooters(doc); doc.save("Bao-cao-cong-no-"+stamp()+".pdf");
}
