import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, Clock, Wallet } from "lucide-react";
import { AnimatedNumber, percentNumber, useChartAnimation } from "@/components/dashboard/animation";
import { useFilters } from "@/lib/filters";
import { useFilteredRecords } from "@/lib/use-filtered";
import { replaceDepositAllocations, useMe, useRecords, customerDepositsQuery, depositAllocationsQuery, type SalesRecord } from "@/lib/data";
import { depositErrorMessage } from "@/lib/deposit-errors";
import { supabase } from "@/integrations/supabase/client";
import { RecordForm, type FormValues } from "@/components/RecordForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { agingBucket, dateRangeLabel, daysOwed, inDateRange, debtAmount, debtWarning, depositAppliedForRecord, formatDateVN, formatVND, PERIOD_LABELS } from "@/lib/finance";
import { shortMoney } from "@/components/dashboard/ui";
import { DashboardFrame, DashboardHero, DashboardRing, REVENUE_COLORS, RevenueMetric, RevenueProgress, RevenueSection, Sparkline } from "@/components/dashboard/revenue-ui";
import { buildTrend } from "@/components/dashboard/trend";
import { ExportReportButton } from "@/components/ExportReportButton";
import { exportDebtReport, type DebtReportGroup } from "@/lib/export-report";
import { cn } from "@/lib/utils";
import { DebtDetails } from "@/components/dashboard/debt-details";
import { DepositManagementDialog } from "@/components/DepositManagementDialog";
import { debtDetailRemaining } from "@/lib/debt-details";

export const Route = createFileRoute("/_authenticated/dashboard-cong-no")({
  head: () => ({
    meta: [
      { title: "Dashboard Công nợ — Vietcasa" },
      { name: "description", content: "Công nợ phải thu, quá hạn và tuổi nợ Vietcasa." },
      { property: "og:title", content: "Dashboard Công nợ — Vietcasa" },
      { property: "og:description", content: "Công nợ phải thu, quá hạn và tuổi nợ Vietcasa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DebtDashboard,
});

/** Signed net debt contribution from the shared remaining-debt formula. */
const debtLeft = (r: SalesRecord, allocations: Parameters<typeof debtDetailRemaining>[1] = []) => debtDetailRemaining(r, allocations);
/** Đã thu của phiếu = Công nợ (Doanh số − Chiết khấu + VAT) − Công nợ còn lại. */
const debtPaid = (r: SalesRecord, allocations: Parameters<typeof debtDetailRemaining>[1] = []) => debtAmount(r) - debtLeft(r, allocations);
const appliedDeposit = (r: SalesRecord, allocations: NonNullable<Parameters<typeof debtDetailRemaining>[1]>) => depositAppliedForRecord(r.id, allocations);
const warningFor = (r: SalesRecord, today: Date, allocations: NonNullable<Parameters<typeof debtDetailRemaining>[1]>) => debtWarning({ ...r, deposit: appliedDeposit(r, allocations) }, today);
const daysOwedFor = (r: SalesRecord, today: Date, allocations: NonNullable<Parameters<typeof debtDetailRemaining>[1]>) => daysOwed({ ...r, deposit: appliedDeposit(r, allocations) }, today);

function DebtDashboard() {
  const animation = useChartAnimation();
  const qc = useQueryClient();
  const { filtered, scope, employees, empMap, today, loading: recordsLoading } = useFilteredRecords();
  const { period, sub } = useFilters();
  const { isAdmin } = useMe();
  const { data: allRecords = [] } = useRecords();
  const customerDepositsQueryResult = useQuery(customerDepositsQuery);
  const allocationsQuery = useQuery(depositAllocationsQuery);
  const allocations = allocationsQuery.data ?? [];
  const employeeIds = scope.map((employee) => employee.id);
  const loading = recordsLoading || (allocationsQuery.isPending && !allocationsQuery.error);
  const [detail, setDetail] = useState<SalesRecord | null>(null);

  async function update(v: FormValues, allocationPlan?: { deposit_id: string; applied_amount: number }[]) {
    if (!detail || !isAdmin) return false;
    const { error } = await supabase.from("sales_records").update(v).eq("id", detail.id);
    if (error) {
      toast.error(depositErrorMessage(error));
      return false;
    }
    if (allocationPlan !== undefined) {
      try { await replaceDepositAllocations(detail.id, allocationPlan); await qc.invalidateQueries({ queryKey: ["deposit-allocations"] }); }
      catch (allocationError) {
        toast.error(depositErrorMessage(allocationError));
        await qc.invalidateQueries({ queryKey: ["records"] });
        return false;
      }
    }
    toast.success("Đã cập nhật phiếu");
    setDetail(null);
    qc.invalidateQueries({ queryKey: ["records"] });
    return true;
  }

  const s = useMemo(() => {
    const buckets = { safe: 0, soon: 0, overdue: 0 };
    const aging = { "0-30": 0, "31-60": 0, ">60": 0 };
    let debt = 0;
    let paid = 0;
    for (const r of filtered) {
      paid += debtPaid(r, allocations);
      const o = debtLeft(r, allocations);
      debt += o;
      if (o <= 0) continue;
      buckets[warningFor(r, today, allocations)] += o;
      aging[agingBucket(daysOwedFor(r, today, allocations) ?? 0)] += o;
    }
    const perEmp = scope.map((e) => {
      const rs = filtered.filter((r) => r.employee_id === e.id);
      return {
        name: e.full_name.split(" ").slice(-2).join(" "),
        collected: rs.reduce((a, r) => a + debtPaid(r, allocations), 0),
        debt: rs.reduce((sum, record) => sum + debtLeft(record, allocations), 0),
        chartDebt: rs.reduce((sum, record) => sum + Math.max(0, debtLeft(record, allocations)), 0),
      };
    });
    const alerts = filtered.filter((r) => debtLeft(r, allocations) > 0 && warningFor(r, today, allocations) !== "safe").sort((a, b) => a.due_date.localeCompare(b.due_date));
    return { buckets, aging, debt, paid, perEmp, alerts };
  }, [filtered, scope, today, allocations]);

  const pie = [
    { name: "Trong hạn", value: s.buckets.safe, color: REVENUE_COLORS[1] },
    { name: "Sắp đến hạn (<7 ngày)", value: s.buckets.soon, color: REVENUE_COLORS[3] },
    { name: "Quá hạn", value: s.buckets.overdue, color: "var(--color-destructive)" },
  ];
  const agingData = [
    { label: "0–30 ngày", value: s.aging["0-30"], color: REVENUE_COLORS[0] },
    { label: "31–60 ngày", value: s.aging["31-60"], color: REVENUE_COLORS[3] },
    { label: "> 60 ngày", value: s.aging[">60"], color: "var(--color-destructive)" },
  ];

  const display = useMemo(() => ({
    debt: buildTrend(filtered, period, today, (r) => debtLeft(r, allocations), sub),
    paid: buildTrend(filtered, period, today, (r) => debtPaid(r, allocations), sub),
    overdue: buildTrend(filtered, period, today, (r) => debtLeft(r, allocations) > 0 && warningFor(r, today, allocations) === "overdue" ? debtLeft(r, allocations) : 0, sub),
    soon: buildTrend(filtered, period, today, (r) => debtLeft(r, allocations) > 0 && warningFor(r, today, allocations) === "soon" ? debtLeft(r, allocations) : 0, sub),
  }), [filtered, period, sub, today, allocations]);
  const total = s.debt + s.paid;
  const paidPct = total > 0 ? s.paid / total * 100 : 0;
  const grossDebt = s.buckets.safe + s.buckets.soon + s.buckets.overdue;
  const overpaidRecords = filtered.filter((r) => debtLeft(r, allocations) < 0);
  const overpaidTotal = -overpaidRecords.reduce((sum, r) => sum + debtLeft(r, allocations), 0);
  const employeeTooltip = <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)", fontSize: 12 }} formatter={(value: number, name: string, entry: { payload?: { debt?: number } }) => [formatVND(name === "Còn nợ" ? entry.payload?.debt ?? 0 : value), name]} />;
  const scopeLabel = scope.length === 1 ? scope[0]?.full_name : `${scope.length} nhân viên`;

  // Dữ liệu xuất báo cáo: nhóm theo Nhân viên → Khách hàng/Công trình, tách Công nợ mới / Sắp đến hạn / Quá hạn.
  // Mọi con số tiền tệ trong báo cáo đều lấy từ "Công nợ còn lại" (remainingDebt).
  const debtGroups = useMemo<DebtReportGroup[]>(
    () =>
      scope
        .map((e) => {
          const byCustomer = new Map<string, { fresh: number; soon: number; overdue: number }>();
          for (const r of filtered.filter((x) => x.employee_id === e.id && debtLeft(x, allocations) > 0)) {
            const customer = r.customer.trim() || r.project.trim() || "Chưa phân loại";
            const cell = byCustomer.get(customer) ?? { fresh: 0, soon: 0, overdue: 0 };
            const w = warningFor(r, today, allocations);
            cell[w === "overdue" ? "overdue" : w === "soon" ? "soon" : "fresh"] += debtLeft(r, allocations);
            byCustomer.set(customer, cell);
          }
          return { employee: e.full_name, rows: [...byCustomer].map(([customer, v]) => ({ customer, ...v })) };
        })
        .filter((g) => g.rows.length > 0),
    [filtered, scope, today, allocations],
  );
  const debtTotals = useMemo(() => {
    let total = 0, soon = 0, overdue = 0;
    for (const g of debtGroups) for (const r of g.rows) { total += r.fresh + r.soon + r.overdue; soon += r.soon; overdue += r.overdue; }
    return { total, soon, overdue };
  }, [debtGroups]);
  const chartTooltip = <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)", fontSize: 12 }} formatter={(v: number) => formatVND(v)} />;

  return (
    <DashboardFrame
      title="Dashboard Công nợ"
      subtitle={`${scopeLabel} · ${PERIOD_LABELS[period]}${period === "week" ? " (Thứ 2 – Thứ 7)" : ""}`}
      today={today}
      headerAction={
        <div className="flex flex-wrap items-center gap-2"><DepositManagementDialog isAdmin={isAdmin} /><ExportReportButton
          onExport={(format, range) => {
            if (!range) {
              return exportDebtReport(format, {
                scopeLabel: scopeLabel ?? "Tất cả nhân viên",
                periodLabel: PERIOD_LABELS[period],
                totalDebt: debtTotals.total,
                totalSoon: debtTotals.soon,
                totalOverdue: debtTotals.overdue,
                groups: debtGroups,
                customerDeposits: customerDepositsQueryResult.data ?? [],
                depositAllocations: allocationsQuery.data ?? [],
                records: allRecords,
                empMap,
              });
            }
            // Khoảng ngày tùy chỉnh: phiếu trong phạm vi nhân viên có ngày phiếu nằm trong khoảng.
            const ids = new Set(scope.map((e) => e.id));
            const rows = allRecords.filter((r) => ids.has(r.employee_id) && inDateRange(r.record_date, range) && debtLeft(r, allocations) > 0);
            const groups = scope
              .map((e) => {
                const byCustomer = new Map<string, { fresh: number; soon: number; overdue: number }>();
                for (const r of rows.filter((x) => x.employee_id === e.id)) {
                  const customer = r.customer.trim() || r.project.trim() || "Chưa phân loại";
                  const cell = byCustomer.get(customer) ?? { fresh: 0, soon: 0, overdue: 0 };
                  const w = warningFor(r, today, allocations);
                  cell[w === "overdue" ? "overdue" : w === "soon" ? "soon" : "fresh"] += debtLeft(r, allocations);
                  byCustomer.set(customer, cell);
                }
                return { employee: e.full_name, rows: [...byCustomer].map(([customer, v]) => ({ customer, ...v })) };
              })
              .filter((g) => g.rows.length > 0);
            const sumBy = (w: string) => rows.filter((r) => debtLeft(r, allocations) > 0 && warningFor(r, today, allocations) === w).reduce((netDebt, r) => netDebt + debtLeft(r, allocations), 0);
            return exportDebtReport(format, {
              scopeLabel: scopeLabel ?? "Tất cả nhân viên",
              periodLabel: dateRangeLabel(range),
              totalDebt: rows.reduce((sum, r) => sum + debtLeft(r, allocations), 0),
              totalSoon: sumBy("soon"),
              totalOverdue: sumBy("overdue"),
              groups,
              customerDeposits: customerDepositsQueryResult.data ?? [],
              depositAllocations: allocationsQuery.data ?? [],
              records: allRecords,
              empMap,
            });
          }}
        /></div>
      }
    >
      {allocationsQuery.error && <div role="alert" className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Không tải được dữ liệu phân bổ tiền cọc: {depositErrorMessage(allocationsQuery.error)} Số liệu công nợ có thể chưa cập nhật.</div>}
      {loading ? <p className="py-12 text-muted-foreground">Đang tải dữ liệu...</p> : <>
        <DashboardHero label="Tổng quan công nợ">
          <div className="min-w-0"><p className="text-xs font-semibold uppercase">Tổng công nợ phải thu · {PERIOD_LABELS[period]}</p><p data-testid="debt-total" className="mt-3 break-words text-3xl font-bold tabular-nums sm:text-4xl"><AnimatedNumber value={s.debt} /></p><p className="mt-4 text-xs text-revenue-hero-foreground/70">{scopeLabel}</p>{overpaidTotal > 0 && <p className="mt-2 text-[10px] text-revenue-hero-foreground/70">Điều chỉnh thừa tiền: <AnimatedNumber value={-overpaidTotal} /> ({overpaidRecords.length} phiếu)</p>}<div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2"><div><p className="break-words text-xl font-semibold"><AnimatedNumber value={s.paid} /></p><p className="mt-1 text-xs text-revenue-hero-foreground/70">Đã thu</p></div><div><p className="break-words text-xl font-semibold"><AnimatedNumber value={s.buckets.overdue} /></p><p className="mt-1 text-xs text-revenue-hero-foreground/70">Quá hạn</p></div></div></div>
          <div className="min-w-0 border-y border-revenue-hero-foreground/15 py-4 xl:border-y-0 xl:py-0"><div className="mb-3 flex justify-between gap-3 text-xs text-revenue-hero-foreground/75"><span>Công nợ theo ngày lập phiếu</span><span>{PERIOD_LABELS[period]}</span></div><Sparkline data={display.debt} color="var(--revenue-hero-foreground)" large /><div className="mt-3 flex justify-between text-[10px] text-revenue-hero-foreground/60"><span>{display.debt[0]?.label ?? "—"}</span><span>{display.debt.at(-1)?.label ?? "—"}</span></div></div>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 xl:flex xl:flex-col xl:text-center"><DashboardRing pct={paidPct} hasValue={s.debt !== 0 || total > 0} centerValue={s.debt} centerFormat={shortMoney} label="Công nợ ròng" progressLabel="Tỷ lệ đã thu" /><div><p className="text-xs font-medium">Đã thu / Tổng giá trị phiếu</p><p className="mt-2 break-words text-sm font-semibold"><AnimatedNumber value={total} /></p></div></div>
        </DashboardHero>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <RevenueMetric icon={Wallet} label="Tổng công nợ phải thu" value={<AnimatedNumber value={s.debt} />} data={display.debt} color={REVENUE_COLORS[0]} hint="Còn phải thu" />
          <RevenueMetric icon={CheckCircle2} label="Đã thu" value={<AnimatedNumber value={s.paid} />} data={display.paid} color={REVENUE_COLORS[1]} hint="Giá trị đã thanh toán" />
          <RevenueMetric icon={AlertTriangle} label="Quá hạn" value={<AnimatedNumber value={s.buckets.overdue} />} data={display.overdue} color="var(--destructive)" hint="Công nợ quá hạn thanh toán" />
          <RevenueMetric icon={Clock} label="Sắp đến hạn (<7 ngày)" value={<AnimatedNumber value={s.buckets.soon} />} data={display.soon} color={REVENUE_COLORS[3]} hint="Cần theo dõi thanh toán" />
        </div>
        <div className="grid gap-5 xl:grid-cols-3">
          <RevenueSection title="Tuổi nợ" className="xl:col-span-2"><div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={agingData} margin={{ top: 12, right: 0, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 4" stroke="var(--border)" vertical={false} /><XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} /><YAxis tickFormatter={shortMoney} fontSize={10} tickLine={false} axisLine={false} />{chartTooltip}<Bar {...animation} dataKey="value" name="Còn nợ" maxBarSize={52} radius={[6, 6, 0, 0]}>{agingData.map((a) => <Cell key={a.label} fill={a.color} />)}</Bar></BarChart></ResponsiveContainer></div><ul className="mt-5 space-y-4 border-t pt-5">{agingData.map((a) => <li key={a.label} className="grid grid-cols-[1fr_auto] gap-2"><span className="text-xs">{a.label}</span><span className="text-xs font-semibold"><AnimatedNumber value={a.value} /></span><div className="col-span-2"><RevenueProgress pct={grossDebt > 0 ? a.value / grossDebt * 100 : 0} color={a.color} label={a.label} /></div></li>)}</ul></RevenueSection>
          <RevenueSection title="Cơ cấu công nợ"><div className="relative mx-auto h-56 max-w-72"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie {...animation} data={grossDebt > 0 ? pie : [{ name: "Chưa có công nợ", value: 1, color: "var(--muted)" }]} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="90%" paddingAngle={3} stroke="var(--card)">{(grossDebt > 0 ? pie : [{ name: "Trống", color: "var(--muted)" }]).map((p) => <Cell key={p.name} fill={p.color} />)}</Pie>{grossDebt > 0 && chartTooltip}</PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-[11px] text-muted-foreground">Còn phải thu</span><span className="mt-1 text-xl font-bold"><AnimatedNumber value={s.debt} format={shortMoney} /></span></div></div><ul className="mt-5 space-y-5">{pie.map((p) => <li key={p.name}><div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: p.color }} />{p.name}</span><span className="font-semibold"><AnimatedNumber value={p.value} format={shortMoney} /> <span className="ml-2 font-normal text-muted-foreground"><AnimatedNumber value={grossDebt > 0 ? p.value / grossDebt * 100 : 0} format={percentNumber} /></span></span></div><RevenueProgress pct={grossDebt > 0 ? p.value / grossDebt * 100 : 0} color={p.color} label={p.name} /></li>)}</ul></RevenueSection>
        </div>
        <RevenueSection title="Đã thu vs Còn nợ theo nhân viên"><div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={s.perEmp} margin={{ top: 12, right: 0, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 4" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} /><YAxis tickFormatter={shortMoney} fontSize={10} tickLine={false} axisLine={false} />{employeeTooltip}<Legend wrapperStyle={{ fontSize: 11 }} /><Bar {...animation} dataKey="collected" stackId="a" name="Đã thu" fill={REVENUE_COLORS[1]} maxBarSize={48} /><Bar {...animation} dataKey="chartDebt" stackId="a" name="Còn nợ" fill={REVENUE_COLORS[0]} maxBarSize={48} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div></RevenueSection>
        <DebtDetails records={filtered} allRecords={allRecords} employees={employees} empMap={empMap} employeeIds={scope.length === employees.length ? undefined : employeeIds} />
        <RevenueSection title={`Cảnh báo công nợ (${s.alerts.length})`} aside={<Clock className="size-4 text-revenue-gold" />}>
          <ul className="max-h-[32rem] divide-y overflow-y-auto pr-1">{s.alerts.map((r) => { const w = warningFor(r, today, allocations); const left = debtLeft(r, allocations); const worth = debtAmount(r); return <li key={r.id} className="grid gap-4 py-5 lg:grid-cols-[1.2fr_1fr_1fr] lg:items-center"><div className="min-w-0"><Button type="button" variant="link" className="h-auto break-words p-0 text-sm font-semibold" aria-label={`Xem phiếu ${r.voucher_no}`} onClick={() => setDetail(r)}>{r.voucher_no}</Button><p className="mt-2 break-words text-xs text-muted-foreground">{r.customer || "Chưa có khách hàng"} · {empMap.get(r.employee_id)?.full_name}</p></div><div><span className={cn("inline-block rounded-full px-3 py-1 text-[10px] font-medium", w === "overdue" ? "bg-destructive/10 text-destructive" : "bg-revenue-gold/15 text-warning-foreground")}>{w === "overdue" ? "Quá hạn" : "Sắp đến hạn"} · {formatDateVN(r.due_date)}</span><p className="mt-2 text-[10px] text-muted-foreground">{daysOwedFor(r, today, allocations)} ngày nợ</p></div><div><p className="mb-3 text-sm font-semibold tabular-nums lg:text-right"><AnimatedNumber value={left} /></p><RevenueProgress pct={worth > 0 ? left / worth * 100 : 0} color={w === "overdue" ? "var(--destructive)" : REVENUE_COLORS[3]} label={`Còn nợ ${r.voucher_no}`} /></div></li>; })}</ul>
          {s.alerts.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">Không có khoản nợ cần cảnh báo.</p>}
        </RevenueSection>
      </>}
      <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto">
          <DialogHeader><DialogTitle>Chi tiết phiếu {detail?.voucher_no}</DialogTitle><DialogDescription>{isAdmin ? "Xem và cập nhật thông tin phiếu." : "Thông tin doanh số và công nợ của phiếu."}</DialogDescription></DialogHeader>
          {detail && <RecordForm key={detail.id} initial={detail} employees={employees} lockEmployee={!isAdmin} readOnly={!isAdmin} isAdmin={isAdmin} submitLabel="Lưu thay đổi" onSubmit={update} />}
        </DialogContent>
      </Dialog>
    </DashboardFrame>
  );
}
