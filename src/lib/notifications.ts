import type { AppRole, Employee, SalesRecord } from "./data";
import { debtWarning, formatVND, kpiStatus, netRevenue, periodKpi, remainingDebt, type Warning } from "./finance";

type KpiTarget = Parameters<typeof periodKpi>[0][number];

export interface NotificationItem {
  key: string;
  kind: "kpi" | "soon" | "overdue";
  title: string;
  detail: string;
  /** Thời điểm sinh thông báo (ISO) — dùng để sắp xếp mới nhất lên đầu. */
  createdAt: string;
  record?: SalesRecord;
}

/** Ngày trong tháng được phép sinh thông báo KPI. */
export const KPI_CHECK_DAYS = [1, 15, 22] as const;

export function isKpiCheckDay(today: Date): boolean {
  return (KPI_CHECK_DAYS as readonly number[]).includes(today.getDate());
}

function dayStamp(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Admin xem toàn bộ thông báo; Ban Giám Đốc giữ quyền xem toàn bộ như trước;
 * Quản lý / Nhân viên chỉ xem thông báo của chính nhân viên gắn với tài khoản.
 */
export function notificationEmployees(employees: Employee[], role: AppRole, me: Employee | null | undefined): Employee[] {
  if (role === "admin" || role === "director") return employees;
  return me ? employees.filter((e) => e.id === me.id) : [];
}

/**
 * Quét hằng ngày: mỗi phiếu chỉ có đúng 1 thông báo nhắc nợ (khóa theo phiếu + ngày quét),
 * thông báo hôm nay ghi đè thông báo cũ. KPI chỉ sinh vào ngày 1, 15, 22.
 */
export function generateNotifications(
  records: SalesRecord[],
  scope: Employee[],
  targets: KpiTarget[],
  today: Date,
): NotificationItem[] {
  const ids = new Set(scope.map((e) => e.id));
  const mine = records.filter((r) => ids.has(r.employee_id));
  const stamp = dayStamp(today);
  const createdAt = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();
  const items: NotificationItem[] = [];

  if (isKpiCheckDay(today)) {
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    for (const e of scope) {
      const sales = mine
        .filter((r) => r.employee_id === e.id && new Date(r.record_date) >= monthStart && new Date(r.record_date) <= today)
        .reduce((a, r) => a + netRevenue(r), 0);
      const target = periodKpi(targets, e.id, "month", today, e.monthly_target);
      if (target > 0 && kpiStatus((sales / target) * 100) === "missed") {
        items.push({
          key: `kpi-${e.id}-${stamp}`,
          kind: "kpi",
          title: `${e.full_name} chưa đạt KPI tháng`,
          detail: `Đạt ${((sales / target) * 100).toFixed(0)}% · ${formatVND(sales)} / ${formatVND(target)}`,
          createdAt,
        });
      }
    }
  }

  // Upsert theo phiếu: Map khóa theo id phiếu → luôn giữ đúng 1 thông báo mới nhất.
  const debt = new Map<string, NotificationItem>();
  for (const r of mine) {
    // Công nợ còn lại (Doanh số − Chiết khấu + VAT − Cọc − Đã thanh toán): cùng công thức với bảng Phiếu và Dashboard Công nợ.
    const left = remainingDebt(r);
    if (left <= 0) continue;
    const w = debtWarning(r, today);
    if (w === "safe") continue;
    const kind = w as Exclude<Warning, "safe">;
    debt.set(r.id, {
      key: `debt-${r.id}-${stamp}`,
      kind,
      title: `Phiếu ${r.voucher_no} ${kind === "overdue" ? "đã quá hạn" : "sắp đến hạn"}`,
      detail: `${r.customer || "Chưa có khách hàng"} · Còn nợ ${formatVND(left)}`,
      createdAt,
      record: r,
    });
  }
  items.push(...debt.values());
  return sortNewestFirst(items);
}

/** Chỉ sắp theo thời gian tạo, mới nhất lên đầu (không phụ thuộc trạng thái đã đọc). */
export function sortNewestFirst<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
