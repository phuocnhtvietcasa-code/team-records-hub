import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bell, Clock, Target } from "lucide-react";
import { RecordForm } from "@/components/RecordForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { useEmployees, useMe, useRecords, type SalesRecord } from "@/lib/data";
import { cn } from "@/lib/utils";

type Kind = "kpi" | "soon" | "overdue";
interface AlertItem {
  key: string;
  kind: Kind;
  title: string;
  detail: string;
  createdAt: string;
  recordId: string | null;
  read: boolean;
}

const KIND_ICON = { kpi: Target, soon: Clock, overdue: AlertTriangle } as const;
const KIND_STYLE: Record<Kind, string> = {
  kpi: "bg-warning/15 text-warning-foreground",
  soon: "bg-revenue-gold/15 text-warning-foreground",
  overdue: "bg-destructive/10 text-destructive",
};
const KIND_LABEL: Record<Kind, string> = { kpi: "KPI chưa đạt", soon: "Sắp đến hạn", overdue: "Quá hạn" };

// Chỉ dùng để chống bắn lặp thông báo hệ thống (không phải trạng thái đã đọc).
const PUSHED_KEY = "vietcasa-notif-pushed";

function loadKeys(key: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export const notificationsQueryKey = ["notifications"] as const;

/** Đọc thông báo do tác vụ nền tạo ra; quyền xem do máy chủ lọc theo tài khoản. */
async function fetchNotifications(userId: string): Promise<AlertItem[]> {
  const [{ data: rows, error }, { data: reads, error: e2 }] = await Promise.all([
    supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(300),
    supabase.from("notification_reads").select("notification_id, read_at").eq("user_id", userId),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  const readAt = new Map((reads ?? []).map((r) => [r.notification_id, r.read_at]));
  return (rows ?? []).map((n) => {
    const r = readAt.get(n.id);
    return {
      key: n.id,
      kind: n.kind as Kind,
      title: n.title,
      detail: n.detail,
      createdAt: n.created_at,
      recordId: n.record_id,
      // Thông báo được ghi đè hằng ngày → chưa đọc lại nếu mới hơn lần đọc trước.
      read: !!r && r >= n.created_at,
    };
  });
}

export function NotificationBell() {
  const { me } = useMe();
  const userId = me?.id ?? "";
  const qc = useQueryClient();
  const { data: employees = [] } = useEmployees();
  const { data: records = [] } = useRecords();
  const { data: alerts = [], isLoading: loading } = useQuery({
    queryKey: [...notificationsQueryKey, userId],
    queryFn: () => fetchNotifications(userId),
    enabled: !!userId,
    refetchInterval: 5 * 60 * 1000,
  });
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<SalesRecord | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [pushed, setPushed] = useState<string[]>([]);

  useEffect(() => {
    setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    setPushed(loadKeys(PUSHED_KEY));
  }, []);

  const recordMap = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);

  // Số thông báo CHƯA ĐỌC — hiển thị trên badge của chuông.
  const newCount = alerts.filter((a) => !a.read).length;
  // Sắp xếp theo thời gian tạo (mới nhất lên đầu) — đã sắp sẵn từ máy chủ.
  const ordered = alerts;

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("notification_reads")
        .upsert({ notification_id: id, user_id: userId, read_at: new Date().toISOString() });
      if (error) throw error;
    },
    onMutate: (id) => {
      qc.setQueryData<AlertItem[]>([...notificationsQueryKey, userId], (old) =>
        old?.map((a) => (a.key === id ? { ...a, read: true } : a)),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notificationsQueryKey }),
  });

  // Bắn thông báo hệ thống cho thông báo chưa đọc mới (đã được cấp quyền).
  useEffect(() => {
    if (permission !== "granted" || loading || alerts.length === 0) return;
    const fresh = alerts.filter((a) => !a.read && !pushed.includes(a.key + a.createdAt));
    if (fresh.length === 0) return;
    for (const a of fresh.slice(0, 3)) {
      try {
        new Notification(`Vietcasa — ${KIND_LABEL[a.kind]}`, { body: `${a.title}\n${a.detail}`, tag: a.key });
      } catch {
        /* một số trình duyệt chặn tạo Notification ngoài sự kiện người dùng */
      }
    }
    const next = [...pushed, ...fresh.map((a) => a.key + a.createdAt)].slice(-500);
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
            const Icon = KIND_ICON[a.kind] ?? Bell;
            const isNew = !a.read;
            const rec = a.recordId ? recordMap.get(a.recordId) : undefined;
            return (
              <li
                key={a.key}
                className={cn("flex items-start gap-3 px-4 py-3", isNew && "bg-muted/50", rec && "cursor-pointer hover:bg-muted/70")}
                onClick={() => {
                  if (isNew) markRead.mutate(a.key);
                  if (!rec) return;
                  setDetail(rec);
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
