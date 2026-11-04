import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bell, Clock, Target } from "lucide-react";
import { RecordForm } from "@/components/RecordForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFilteredRecords } from "@/lib/use-filtered";
import { useKpiTargets, type SalesRecord } from "@/lib/data";
import { debtWarning, formatVND, kpiStatus, netRevenue, outstanding, periodKpi, type Warning } from "@/lib/finance";
import { cn } from "@/lib/utils";

interface AlertItem {
  key: string;
  kind: "kpi" | "soon" | "overdue";
  title: string;
  detail: string;
  record?: SalesRecord;
}

const KIND_ICON = { kpi: Target, soon: Clock, overdue: AlertTriangle } as const;
const KIND_STYLE: Record<AlertItem["kind"], string> = {
  kpi: "bg-warning/15 text-warning-foreground",
  soon: "bg-revenue-gold/15 text-warning-foreground",
  overdue: "bg-destructive/10 text-destructive",
};
const KIND_LABEL: Record<AlertItem["kind"], string> = { kpi: "KPI chưa đạt", soon: "Sắp đến hạn", overdue: "Quá hạn" };

// "vietcasa-notif-seen": các thông báo người dùng đã bấm xem (đánh dấu ĐÃ ĐỌC).
const SEEN_KEY = "vietcasa-notif-seen";
// "vietcasa-notif-pushed": các thông báo đã bắn thông báo hệ thống (chống lặp).
const PUSHED_KEY = "vietcasa-notif-pushed";

function loadKeys(key: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function NotificationBell() {
  // Chỉ lấy các phiếu thuộc quyền quản lý của tài khoản đang đăng nhập
  // (Admin: tất cả; Quản lý: team mình; Nhân viên: phiếu của mình).
  const { listFiltered, listScope, employees, today, loading } = useFilteredRecords();
  const { data: targets = [] } = useKpiTargets();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<SalesRecord | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [seen, setSeen] = useState<string[]>([]);
  const [pushed, setPushed] = useState<string[]>([]);

  useEffect(() => {
    setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    setSeen(loadKeys(SEEN_KEY));
    setPushed(loadKeys(PUSHED_KEY));
  }, []);

  const alerts = useMemo<AlertItem[]>(() => {
    if (loading) return [];
    const items: AlertItem[] = [];
    // KPI chưa đạt: nhân viên trong phạm vi quản lý có mức hoàn thành dưới 70%.
    for (const e of listScope) {
      const rs = listFiltered.filter((r) => r.employee_id === e.id);
      const sales = rs.reduce((a, r) => a + netRevenue(r), 0);
      const target = periodKpi(targets, e.id, "month", today, e.monthly_target);
      if (target > 0 && kpiStatus((sales / target) * 100) === "missed") {
        items.push({
          key: `kpi-${e.id}-${today.getFullYear()}-${today.getMonth()}`,
          kind: "kpi",
          title: `${e.full_name} chưa đạt KPI tháng`,
          detail: `Đạt ${((sales / target) * 100).toFixed(0)}% · ${formatVND(sales)} / ${formatVND(target)}`,
        });
      }
    }
    // Công nợ sắp đến hạn / quá hạn.
    const debtAlerts = listFiltered
      .filter((r) => outstanding(r) > 0 && debtWarning(r, today) !== "safe")
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    for (const r of debtAlerts) {
      const w = debtWarning(r, today) as Exclude<Warning, "safe">;
      items.push({
        key: `debt-${r.id}-${w}`,
        kind: w,
        title: `Phiếu ${r.voucher_no} ${w === "overdue" ? "đã quá hạn" : "sắp đến hạn"}`,
        detail: `${r.customer || "Chưa có khách hàng"} · Còn nợ ${formatVND(outstanding(r))}`,
        record: r,
      });
    }
    return items;
  }, [listFiltered, listScope, targets, today, loading]);

  // Số thông báo CHƯA ĐỌC (chưa từng bấm xem) — hiển thị trên badge của chuông.
  const newCount = alerts.filter((a) => !seen.includes(a.key)).length;

  // Sắp xếp: thông báo chưa đọc lên đầu, đã đọc xuống cuối (giữ thứ tự cũ trong từng nhóm).
  const ordered = useMemo(
    () => [...alerts].sort((a, b) => Number(seen.includes(a.key)) - Number(seen.includes(b.key))),
    [alerts, seen],
  );

  // Bấm vào một thông báo → đánh dấu ĐÃ ĐỌC (badge tự giảm, chữ hết đậm).
  function markRead(key: string) {
    if (seen.includes(key)) return;
    const next = [...seen, key].slice(-500);
    setSeen(next);
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  }

  // Bắn thông báo hệ thống cho cảnh báo mới (đã được cấp quyền).
  // Dùng danh sách "đã bắn" riêng để không tự đánh dấu thông báo là đã đọc.
  useEffect(() => {
    if (permission !== "granted" || loading || alerts.length === 0) return;
    const fresh = alerts.filter((a) => !pushed.includes(a.key));
    if (fresh.length === 0) return;
    const shown = fresh.slice(0, 3);
    for (const a of shown) {
      try {
        new Notification(`Vietcasa — ${KIND_LABEL[a.kind]}`, { body: `${a.title}\n${a.detail}`, tag: a.key });
      } catch {
        /* một số trình duyệt chặn tạo Notification ngoài sự kiện người dùng */
      }
    }
    const next = [...pushed, ...fresh.map((a) => a.key)].slice(-500);
    setPushed(next);
    localStorage.setItem(PUSHED_KEY, JSON.stringify(next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts, permission, loading]);

  function requestPermission() {
    if (typeof Notification === "undefined") return;
    if (Notification.permission === "default") {
      void Notification.requestPermission().then((p) => setPermission(p));
    }
  }

  return (
    <>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={`Thông báo${newCount > 0 ? ` (${newCount} mới)` : ""}`}
          title="Thông báo"
          className="relative size-11 shrink-0 lg:size-10"
          onClick={requestPermission}
        >
          <Bell className="size-5" />
          {newCount > 0 && (
            <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-destructive-foreground">
              {newCount > 9 ? "9+" : newCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Thông báo ({alerts.length})</p>
          {permission === "default" && (
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={requestPermission}>
              Bật thông báo đẩy
            </Button>
          )}
        </div>
        <ul className="max-h-96 divide-y overflow-y-auto">
          {ordered.map((a) => {
            const Icon = KIND_ICON[a.kind];
            const isNew = !seen.includes(a.key);
            return (
              <li
                key={a.key}
                className={cn("flex items-start gap-3 px-4 py-3", isNew && "bg-muted/50", a.record && "cursor-pointer hover:bg-muted/70")}
                onClick={() => {
                  markRead(a.key);
                  if (!a.record) return;
                  setDetail(a.record);
                  setOpen(false);
                }}
              >
                <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", KIND_STYLE[a.kind])}>
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className={cn("break-words text-xs", isNew ? "font-bold" : "font-semibold")}>{a.title}</p>
                  <p className="mt-1 break-words text-[11px] text-muted-foreground">{a.detail}</p>
                  <p className="mt-1 text-[10px] font-medium text-muted-foreground/80">{KIND_LABEL[a.kind]}</p>
                </div>
              </li>
            );
          })}
          {alerts.length === 0 && <li className="px-4 py-8 text-center text-xs text-muted-foreground">Không có cảnh báo nào.</li>}
        </ul>
      </PopoverContent>
    </Popover>
    <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}>
      <DialogContent className="max-w-2xl overflow-auto">
        <DialogHeader><DialogTitle>Chi tiết phiếu {detail?.voucher_no}</DialogTitle><DialogDescription>Thông tin doanh số và công nợ của phiếu.</DialogDescription></DialogHeader>
        {detail && <RecordForm key={detail.id} initial={detail} employees={employees} readOnly submitLabel="" onSubmit={async () => false} />}
      </DialogContent>
    </Dialog>
    </>
  );
}
