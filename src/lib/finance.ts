export type Nature = "ca_nhan" | "cong_ty";
export type DebtStatus =
  | "chua_thanh_toan"
  | "coc_30"
  | "coc_50"
  | "thanh_toan_1_phan"
  | "thanh_toan_du"
  | "thua_tien"
  | "dang_tru_coc";

export const DEBT_STATUS_LABELS: Record<DebtStatus, string> = {
  chua_thanh_toan: "Chưa thanh toán",
  coc_30: "Cọc 30%",
  coc_50: "Cọc 50%",
  thanh_toan_1_phan: "Thanh toán 1 phần",
  thanh_toan_du: "Thanh toán đủ",
  thua_tien: "Thừa tiền",
  dang_tru_coc: "Đang trừ cọc",
};

export const NATURE_LABELS: Record<Nature, string> = { ca_nhan: "Cá nhân", cong_ty: "Công ty" };

export interface RecordAmounts {
  gross: number;
  discount: number;
  accessories: number;
  vat: number;
  kts_commission: number;
  project_cost: number;
  nature: string;
  deposit: number;
  payment_amount?: number;
  debt_status: string;
}

export interface CustomerDeposit {
  id: string;
  customer_name: string;
  project_name: string;
  normalized_key: string;
  staff_name: string | null;
  staff_id: string | null;
  amount: number;
  refunded_amount: number;
  deposit_date: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface DepositAllocation {
  id: string;
  deposit_id: string;
  sales_record_id: string;
  applied_amount: number;
  created_at?: string;
  updated_at?: string;
}

export function normalizeDepositKey(customerName: string, projectName: string): string {
  const customer = customerName.trim().replace(/\s+/g, " ");
  const project = projectName.trim().replace(/\s+/g, " ");
  return `${customer}||${project}`.toLowerCase();
}

type RevenueInput = Partial<Record<"gross" | "discount" | "accessories" | "vat" | "kts_commission" | "project_cost", number | string | null | undefined>> & { nature?: string | null | undefined };

/** Shared form/table/dashboard formula: normalize money, but do not deduct VAT. */
export function calculateNetRevenue(r: RevenueInput) {
  const number = (value: number | string | null | undefined) => {
    const amount = Number(value || 0);
    return Number.isFinite(amount) ? amount : 0;
  };
  const amounts = {
    gross: number(r.gross), discount: number(r.discount), accessories: number(r.accessories),
    vat: number(r.vat), kts_commission: number(r.kts_commission), project_cost: number(r.project_cost),
  };
  const net = amounts.gross - amounts.discount - amounts.accessories - amounts.kts_commission - amounts.project_cost;
  return { net, employee: net * (r.nature === "cong_ty" ? 0.5 : 1), company: r.nature === "cong_ty" ? net / 2 : 0 };
}

export function netBeforeAllocation(r: RevenueInput): number {
  return calculateNetRevenue(r).net;
}
export function netRevenue(r: RevenueInput): number {
  return calculateNetRevenue(r).employee;
}
export function companyRevenue(r: RevenueInput): number {
  return calculateNetRevenue(r).company;
}
// Compatibility exports delegate to the same formula, not form-only copies.
export const formEmployeeNet = netRevenue;
export const formCompanyNet = companyRevenue;
/** Full net before allocating the employee/company shares. */
export const companyNet = netBeforeAllocation;

export type KpiStatus = "missed" | "near" | "achieved";
export const KPI_STATUS_LABELS: Record<KpiStatus, string> = { missed: "Chưa đạt", near: "Sắp đạt", achieved: "Đã đạt" };
/** Dưới 70%: Chưa đạt · 70% đến dưới 100%: Sắp đạt · từ 100%: Đã đạt. */
export function kpiStatus(pct: number): KpiStatus {
  if (pct >= 100) return "achieved";
  if (pct >= 70) return "near";
  return "missed";
}

export function parseMoneyInput(value: string): number {
  return Number(value.replace(/\D/g, "")) || 0;
}
export function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export interface KpiTarget {
  employee_id: string | null;
  target_year: number;
  period: string;
  period_no: number;
  amount: number;
}
/** Explicit month overrides quarter/3, which overrides year/12; legacy is last fallback. */
export function monthlyKpi(targets: KpiTarget[], employeeId: string | null, year: number, month: number, fallback = 0): number {
  const scoped = targets.filter((t) => t.employee_id === employeeId && t.target_year === year);
  const direct = scoped.find((t) => t.period === "month" && t.period_no === month);
  if (direct) return direct.amount;
  const quarter = scoped.find((t) => t.period === "quarter" && t.period_no === Math.ceil(month / 3));
  if (quarter) return quarter.amount / 3;
  const annual = scoped.find((t) => t.period === "year");
  return annual ? annual.amount / 12 : fallback;
}
export function periodKpi(targets: KpiTarget[], employeeId: string | null, p: Period, today: Date, fallback = 0, sub?: number | null): number {
  const year = p === "year" && sub != null ? sub : today.getFullYear();
  const month = today.getMonth() + 1;
  if (p === "week") return monthlyKpi(targets, employeeId, year, month, fallback) * (6 / 26);
  if (p === "month") return monthlyKpi(targets, employeeId, year, sub ?? month, fallback);
  const start = p === "quarter" ? ((sub ?? Math.floor((month - 1) / 3) + 1) - 1) * 3 + 1 : 1;
  const count = p === "quarter" ? 3 : 12;
  return Array.from({ length: count }, (_, i) => monthlyKpi(targets, employeeId, year, start + i, fallback)).reduce((sum, n) => sum + n, 0);
}

/** Chỉ Admin được Thêm/Sửa/Xóa trên toàn hệ thống. */
export function canWriteRecords(role: string): boolean {
  return role === "admin";
}

export interface TeamEmployee {
  id: string;
  team: string;
  team_role: string;
}
/** Dashboard scope: Admin/Quản lý xem toàn công ty; Nhân viên chỉ xem số liệu cá nhân. */
export function readableEmployees<T extends TeamEmployee>(employees: T[], role: string, own: TeamEmployee | null | undefined): T[] {
  if (role === "admin" || role === "manager" || role === "director") return employees;
  return employees.filter((e) => e.id === own?.id);
}
/** Records list scope: Admin xem tất cả; Quản lý xem phiếu của mình và nhân viên cùng team; Nhân viên chỉ xem phiếu của mình. */
export function recordScopeEmployees<T extends TeamEmployee>(employees: T[], role: string, own: TeamEmployee | null | undefined): T[] {
  if (role === "admin" || role === "director") return employees;
  if (role === "manager") {
    return employees.filter((e) => e.id === own?.id || (own != null && own.team.trim() !== "" && e.team === own.team));
  }
  return employees.filter((e) => e.id === own?.id);
}
export function selectedEmployees<T extends { id: string }>(employees: T[], ids: string[] | null): T[] {
  return ids === null ? employees : employees.filter((e) => ids.includes(e.id));
}
export function canWriteEmployeeRecord(role: string, ownId: string | undefined, employeeId: string): boolean {
  return role === "admin";
}
export const COST_FIELDS = [
  { key: "discount", label: "Chiết khấu bán hàng" },
  { key: "accessories", label: "Tiền phụ kiện/dịch vụ" },
  { key: "vat", label: "Thuế GTGT" },
  { key: "kts_commission", label: "Hoa hồng KTS" },
  { key: "project_cost", label: "Chi phí công trình" },
] as const;
export function costBreakdown(records: RecordAmounts[]) {
  const gross = records.reduce((sum, r) => sum + r.gross, 0);
  const items = COST_FIELDS.map(({ key, label }) => {
    const amount = records.reduce((sum, r) => sum + r[key], 0);
    return { key, label, amount, pct: gross > 0 ? amount / gross * 100 : 0 };
  });
  return { gross, items, total: items.reduce((sum, item) => sum + item.amount, 0) };
}

/** Công nợ = Doanh số tổng − Chiết khấu bán hàng + Thuế GTGT. */
export function debtAmount(r: Pick<RecordAmounts, "gross" | "discount" | "vat">): number {
  return r.gross - r.discount + r.vat;
}

/** Signed balance = debt amount − deposit − payment; negative means overpaid and zero means exactly paid. */
export function remainingDebt(r: Pick<RecordAmounts, "gross" | "discount" | "vat" | "deposit" | "payment_amount" | "debt_status">): number {
  return remainingDebtAfterDeposit(r, r.deposit);
}

export function remainingDebtAfterDeposit(r: Pick<RecordAmounts, "gross" | "discount" | "vat" | "payment_amount" | "debt_status">, depositApplied: number): number {
  return debtAmount(r) - depositApplied - (r.payment_amount ?? 0);
}

export function depositAppliedForRecord(recordId: string, allocations: readonly DepositAllocation[]): number {
  return allocations.reduce((sum, allocation) => sum + (allocation.sales_record_id === recordId ? Number(allocation.applied_amount) || 0 : 0), 0);
}

export function remainingDebtWithAllocations(
  record: Pick<RecordAmounts, "gross" | "discount" | "vat" | "payment_amount" | "debt_status"> & { id: string },
  allocations: readonly DepositAllocation[],
): number {
  return remainingDebtAfterDeposit(record, depositAppliedForRecord(record.id, allocations));
}

export type PlannedDepositAllocation = Pick<DepositAllocation, "deposit_id" | "applied_amount">;

/** FIFO allocation plan; existing current-record allocations are replaced, never counted twice. */
export function allocateDepositForRecord(
  record: Pick<RecordAmounts, "gross" | "discount" | "vat" | "payment_amount" | "debt_status"> & { id: string; customer: string; project: string },
  deposits: readonly CustomerDeposit[],
  allocations: readonly DepositAllocation[],
): PlannedDepositAllocation[] {
  if (record.debt_status !== "dang_tru_coc" || !record.customer.trim()) return [];
  const key = normalizeDepositKey(record.customer, record.project);
  const available = deposits
    .filter((deposit) => deposit.normalized_key === key)
    .map((deposit) => ({
      deposit,
      remaining: Math.max(0, (Number(deposit.amount) || 0) - (Number(deposit.refunded_amount) || 0) - allocations.reduce((sum, allocation) =>
        sum + (allocation.deposit_id === deposit.id && allocation.sales_record_id !== record.id ? Number(allocation.applied_amount) || 0 : 0), 0)),
    }))
    .sort((a, b) => a.deposit.deposit_date.localeCompare(b.deposit.deposit_date) || a.deposit.created_at.localeCompare(b.deposit.created_at));
  let toApply = Math.max(0, debtAmount(record) - (record.payment_amount ?? 0));
  const plan: PlannedDepositAllocation[] = [];
  for (const item of available) {
    const applied_amount = Math.min(item.remaining, toApply);
    if (applied_amount > 0) plan.push({ deposit_id: item.deposit.id, applied_amount });
    toApply -= applied_amount;
    if (toApply <= 0) break;
  }
  return plan;
}

/** A final cash payment may normalize invoice status to paid; do not clear its existing ledger deposit allocation. */
export function allocationReplacementAfterStatusNormalization(
  normalizedStatus: DebtStatus,
  currentAllocations: readonly DepositAllocation[],
): PlannedDepositAllocation[] | null {
  if (normalizedStatus === "thanh_toan_du" || normalizedStatus === "thua_tien" || normalizedStatus === "thanh_toan_1_phan") {
    return currentAllocations.map(({ deposit_id, applied_amount }) => ({ deposit_id, applied_amount: Number(applied_amount) || 0 }));
  }
  return null;
}

export function normalizeDebtStatus(r: Pick<RecordAmounts, "gross" | "discount" | "vat" | "deposit" | "payment_amount" | "debt_status">): DebtStatus {
  return normalizeDebtStatusAfterDeposit(r, r.deposit);
}

export function normalizeDebtStatusAfterDeposit(r: Pick<RecordAmounts, "gross" | "discount" | "vat" | "payment_amount" | "debt_status">, depositApplied: number): DebtStatus {
  const remaining = debtAmount(r) - depositApplied - (r.payment_amount ?? 0);
  if (debtAmount(r) === 0 && depositApplied === 0 && (r.payment_amount ?? 0) === 0) return "chua_thanh_toan";
  if (remaining < 0) return "thua_tien";
  if (remaining === 0) return "thanh_toan_du";
  if (r.debt_status === "thua_tien" || r.debt_status === "thanh_toan_du") {
    return depositApplied + (r.payment_amount ?? 0) > 0 ? "thanh_toan_1_phan" : "chua_thanh_toan";
  }
  if (r.debt_status === "chua_thanh_toan" && depositApplied + (r.payment_amount ?? 0) > 0) return "thanh_toan_1_phan";
  return r.debt_status as DebtStatus;
}

export function sumRemainingDebt(records: readonly Pick<RecordAmounts, "gross" | "discount" | "vat" | "deposit" | "payment_amount" | "debt_status">[]): number {
  return records.reduce((netDebt, r) => netDebt + remainingDebt(r), 0);
}

export function positiveRemainingDebtRecords<T extends Pick<RecordAmounts, "gross" | "discount" | "vat" | "deposit" | "payment_amount" | "debt_status">>(records: readonly T[]): T[] {
  return records.filter((r) => remainingDebt(r) > 0);
}

export function grossPercentage(amount: number, gross: number): number {
  return gross > 0 ? amount / gross * 100 : 0;
}

export function isFullyPaid(r: Pick<RecordAmounts, "debt_status">): boolean {
  return r.debt_status === "thanh_toan_du";
}

/** Số tiền còn phải thu thực tế (không âm, 0 nếu đã thanh toán đủ). Giữ nguyên công thức gốc, tách biệt khỏi Công nợ còn lại của form. */
export function outstanding(r: Pick<RecordAmounts, "gross" | "deposit" | "debt_status">): number {
  if (isFullyPaid(r)) return 0;
  return Math.max(r.gross - r.deposit, 0);
}

export function collected(r: Pick<RecordAmounts, "gross" | "deposit" | "debt_status">): number {
  return r.gross - outstanding(r);
}

const DAY = 86_400_000;
function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
export function parseDate(s: string): Date {
  const [y = 1970, m = 1, d = 1] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function toISODate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY);
}

export type Warning = "overdue" | "soon" | "safe";

/** Quá hạn nếu hạn < hôm nay; sắp đến hạn nếu còn ≤ 7 ngày; an toàn nếu đã thu hoặc còn xa. */
export function debtWarning(
  r: Pick<RecordAmounts, "gross" | "discount" | "vat" | "deposit" | "payment_amount" | "debt_status"> & { due_date: string },
  today: Date,
): Warning {
  if (remainingDebt(r) <= 0) return "safe";
  const left = daysBetween(today, parseDate(r.due_date));
  if (left < 0) return "overdue";
  if (left < 7) return "soon";
  return "safe";
}

/** Số ngày nợ tính từ ngày lập phiếu; null khi đã thanh toán đủ. */
export function daysOwed(
  r: Pick<RecordAmounts, "gross" | "discount" | "vat" | "deposit" | "payment_amount" | "debt_status"> & { record_date: string },
  today: Date,
): number | null {
  if (remainingDebt(r) <= 0) return null;
  return Math.max(daysBetween(parseDate(r.record_date), today), 0);
}

export type Period = "week" | "month" | "quarter" | "year" | "all";
export const PERIOD_LABELS: Record<Period, string> = {
  week: "Tuần này",
  month: "Tháng này",
  quarter: "Quý này",
  year: "Năm nay",
  all: "Tất cả",
};

export function periodStart(p: Period, today: Date): Date | null {
  const t = startOfDay(today);
  switch (p) {
    case "week": {
      const dow = (t.getDay() + 6) % 7; // Monday = 0
      return new Date(t.getTime() - dow * DAY);
    }
    case "month":
      return new Date(t.getFullYear(), t.getMonth(), 1);
    case "quarter":
      return new Date(t.getFullYear(), Math.floor(t.getMonth() / 3) * 3, 1);
    case "year":
      return new Date(t.getFullYear(), 0, 1);
    default:
      return null;
  }
}

export interface PeriodRange {
  start: Date;
  end: Date;
}

/** Số tuần trong tháng (mỗi tuần 7 ngày: 1–7, 8–14, 15–21, 22–hết tháng). */
export function monthWeekCount(today: Date): number {
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return Math.ceil(lastDay / 7);
}

/** Tuần (1-based) của ngày `today` trong tháng. */
export function currentMonthWeek(today: Date): number {
  return Math.ceil(today.getDate() / 7);
}

/** Khoảng ngày của kỳ đang chọn; `sub` = tuần trong tháng / tháng trong năm / quý (1-based), null = kỳ hiện tại. */
export function periodRange(p: Period, today: Date, sub?: number | null): PeriodRange | null {
  const t = startOfDay(today);
  const y = t.getFullYear();
  if (p === "week") {
    if (sub == null) {
      const dow = (t.getDay() + 6) % 7;
      const mon = new Date(t.getTime() - dow * DAY);
      return { start: mon, end: new Date(mon.getTime() + 5 * DAY) };
    }
    const first = (sub - 1) * 7 + 1;
    const lastDay = new Date(y, t.getMonth() + 1, 0).getDate();
    const last = Math.min(sub * 7, lastDay);
    return { start: new Date(y, t.getMonth(), first), end: new Date(y, t.getMonth(), last) };
  }
  if (p === "month") {
    const m = sub == null ? t.getMonth() : sub - 1;
    return { start: new Date(y, m, 1), end: new Date(y, m + 1, 0) };
  }
  if (p === "quarter") {
    const q = sub == null ? Math.floor(t.getMonth() / 3) + 1 : sub;
    const firstMonth = (q - 1) * 3;
    return { start: new Date(y, firstMonth, 1), end: new Date(y, firstMonth + 3, 0) };
  }
  if (p === "year") {
    if (sub == null) return { start: new Date(y, 0, 1), end: t };
    return { start: new Date(sub, 0, 1), end: new Date(sub, 11, 31) };
  }
  return null;
}

export function inPeriod(dateStr: string, p: Period, today: Date, sub?: number | null): boolean {
  const range = periodRange(p, today, sub);
  if (!range) return true;
  const d = parseDate(dateStr);
  if (p === "week" && d.getDay() === 0) return false; // Tuần làm việc: Thứ 2 → Thứ 7, không tính Chủ nhật
  // Kỳ hiện tại (sub = null) chỉ tính đến hôm nay; kỳ được chọn tường minh dùng trọn khoảng ngày của kỳ.
  const t = startOfDay(today);
  const end = sub == null && p !== "week" && range.end > t ? t : range.end;
  return d >= range.start && d <= end;
}

/**
 * Dùng cho bảng danh sách phiếu: lấy trọn khoảng ngày của kỳ, không cắt tại hôm nay và không loại Chủ nhật,
 * để phiếu có ngày ghi nhận sau hôm nay (ví dụ nhập trước) vẫn hiển thị. Không dùng cho dashboard/KPI.
 */
export function inPeriodList(dateStr: string, p: Period, today: Date, sub?: number | null): boolean {
  let range = periodRange(p, today, sub);
  if (!range) return true;
  const t = startOfDay(today);
  if (sub == null && p === "year") range = { start: range.start, end: new Date(t.getFullYear(), 11, 31) };
  if (sub == null && p === "week") range = { start: range.start, end: new Date(range.start.getTime() + 6 * DAY) }; // Thứ 2 → Chủ nhật
  const d = parseDate(dateStr);
  return d >= range.start && d <= range.end;
}

/** Hệ số tháng để quy đổi mục tiêu tháng sang kỳ đang lọc; `sub` = năm được chọn tường minh (đủ 12 tháng). */
export function targetMonths(p: Period, today: Date, sub?: number | null): number {
  switch (p) {
    case "week":
      return 6 / 26;
    case "month":
      return 1;
    case "quarter":
      return (today.getMonth() % 3) + 1;
    case "year":
      return sub == null || sub === today.getFullYear() ? today.getMonth() + 1 : 12;
    default:
      return today.getMonth() + 1;
  }
}

export function formatVND(n: number): string {
  return `${Math.round(n).toLocaleString("vi-VN")} đ`;
}
export function formatDateVN(s: string): string {
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}

/** Các ngày làm việc (bỏ Chủ nhật) của tuần đang chọn, dạng yyyy-mm-dd. */
export function weekDays(today: Date, sub?: number | null): string[] {
  const range = periodRange("week", today, sub);
  if (!range) return [];
  const days: string[] = [];
  for (let t = range.start.getTime(); t <= range.end.getTime(); t += DAY) {
    const d = new Date(t);
    if (d.getDay() === 0) continue;
    days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }
  return days;
}

export type AgingBucket = "0-30" | "31-60" | ">60";
export function agingBucket(days: number): AgingBucket {
  return days <= 30 ? "0-30" : days <= 60 ? "31-60" : ">60";
}

// ---- So sánh kỳ (Dashboard Doanh thu) ----

/** Nhãn ngắn của kỳ đang chọn, ví dụ "Tuần 5", "Tháng 11", "Quý 4", "Năm 2026". */
export function periodSubLabel(p: Period, today: Date, sub?: number | null): string {
  switch (p) {
    case "week":
      return `Tuần ${sub ?? currentMonthWeek(today)}`;
    case "month":
      return `Tháng ${sub ?? today.getMonth() + 1}`;
    case "quarter":
      return `Quý ${sub ?? Math.floor(today.getMonth() / 3) + 1}`;
    case "year":
      return `Năm ${sub ?? today.getFullYear()}`;
    default:
      return "Tất cả";
  }
}

/** Mốc thời gian (Date) tương ứng của kỳ liền trước / cùng kỳ năm trước, kèm sub tương đương. */
function referencePoint(p: Period, today: Date, sub: number | null, kind: "prev" | "yoy"): { ref: Date; refSub: number | null } {
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = today.getDate();
  if (p === "week") {
    if (sub == null) {
      const shift = kind === "prev" ? 7 : 364; // cùng thứ trong tuần của năm trước
      return { ref: new Date(today.getTime() - shift * DAY), refSub: null };
    }
    if (kind === "prev") return sub > 1 ? { ref: today, refSub: sub - 1 } : { ref: new Date(y, m - 1, d), refSub: monthWeekCount(new Date(y, m - 1, 1)) };
    return { ref: new Date(y - 1, m, d), refSub: sub };
  }
  if (p === "month") {
    const cur = sub ?? m + 1;
    if (kind === "prev") return cur > 1 ? { ref: today, refSub: cur - 1 } : { ref: new Date(y - 1, 11, d), refSub: 12 };
    return { ref: new Date(y - 1, cur - 1, d), refSub: sub == null ? null : cur };
  }
  if (p === "quarter") {
    const cur = sub ?? Math.floor(m / 3) + 1;
    if (kind === "prev") return cur > 1 ? { ref: today, refSub: cur - 1 } : { ref: new Date(y - 1, 11, d), refSub: 4 };
    return { ref: new Date(y - 1, m, d), refSub: sub == null ? null : cur };
  }
  if (p === "year") {
    const cur = sub ?? y;
    return { ref: new Date(cur - 1, m, d), refSub: cur - 1 };
  }
  return { ref: today, refSub: null };
}

export interface PeriodComparison {
  current: number;
  previous: number;
  yoy: number;
  currentLabel: string;
  previousLabel: string;
  yoyLabel: string;
}

/** So sánh tổng giá trị kỳ đang chọn với kỳ liền trước và cùng kỳ năm trước. Kỳ "Tất cả" không có đối chiếu. */
export function comparePeriods<R extends { record_date: string }>(
  rows: R[],
  p: Period,
  today: Date,
  sub: number | null,
  value: (r: R) => number,
): PeriodComparison | null {
  if (p === "all") return null;
  const sum = (ref: Date, refSub: number | null) =>
    rows.filter((r) => inPeriod(r.record_date, p, ref, refSub)).reduce((s, r) => s + value(r), 0);
  const prev = referencePoint(p, today, sub, "prev");
  const yoy = referencePoint(p, today, sub, "yoy");
  const currentLabel = periodSubLabel(p, today, sub);
  return {
    current: sum(today, sub),
    previous: sum(prev.ref, prev.refSub),
    yoy: sum(yoy.ref, yoy.refSub),
    currentLabel,
    previousLabel: periodSubLabel(p, prev.ref, prev.refSub),
    yoyLabel: periodSubLabel(p, yoy.ref, yoy.refSub),
  };
}

/** % thay đổi so với mốc; null khi mốc = 0 (không đủ cơ sở so sánh). */
export function deltaPct(current: number, base: number): number | null {
  if (base === 0) return null;
  return ((current - base) / Math.abs(base)) * 100;
}

// ---- Khoảng ngày tùy chỉnh cho xuất báo cáo ----
export interface DateRange {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}
export function inDateRange(date: string, range: DateRange): boolean {
  const d = date.slice(0, 10);
  return d >= range.from && d <= range.to;
}
/** KPI cho khoảng ngày tùy chỉnh: KPI tháng chia đều theo số ngày của tháng, cộng dồn từng ngày trong khoảng. */
export function rangeKpi(targets: KpiTarget[], employeeId: string | null, range: DateRange, fallback = 0): number {
  const [fy, fm, fd] = range.from.split("-").map(Number);
  const [ty, tm, td] = range.to.split("-").map(Number);
  const end = Date.UTC(ty!, tm! - 1, td!);
  let total = 0;
  for (let t = Date.UTC(fy!, fm! - 1, fd!); t <= end; t += 86400000) {
    const d = new Date(t);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    total += monthlyKpi(targets, employeeId, y, m, fallback) / days;
  }
  return total;
}
export function dateRangeLabel(range: DateRange): string {
  const f = (s: string) => s.split("-").reverse().join("/");
  return `${f(range.from)} – ${f(range.to)}`;
}
