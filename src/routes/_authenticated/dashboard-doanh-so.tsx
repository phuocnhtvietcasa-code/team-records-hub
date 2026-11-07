import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownToLine, ArrowUpFromLine, FileText, Target, Trophy } from "lucide-react";
import { AnimatedNumber, integerNumber, percentNumber, useChartAnimation } from "@/components/dashboard/animation";
import { useFilters } from "@/lib/filters";
import { useKpiTargets, useMe, useRecords } from "@/lib/data";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { useFilteredRecords } from "@/lib/use-filtered";
import { companyRevenue, comparePeriods, costBreakdown, dateRangeLabel, inDateRange, rangeKpi, formatVND, kpiStatus, KPI_STATUS_LABELS, monthlyKpi, netRevenue, periodKpi, PERIOD_LABELS } from "@/lib/finance";
import { shortMoney } from "@/components/dashboard/ui";
import { DashboardFrame, DashboardHero, DashboardRing, COST_COLORS, KPI_STATUS_COLOR, KpiStatusBadge, REVENUE_COLORS, RevenueMetric, RevenueProgress, RevenueSection, Sparkline, TrendBadge } from "@/components/dashboard/revenue-ui";
import { buildTrend } from "@/components/dashboard/trend";
import { ExportReportButton } from "@/components/ExportReportButton";
import { exportSalesReport } from "@/lib/export-report";
import { cn } from "@/lib/utils";
import { NATURE_LABELS } from "@/lib/finance";

export const Route = createFileRoute("/_authenticated/dashboard-doanh-so")({
  head: () => ({
    meta: [
      { title: "Dashboard Doanh số — Vietcasa" },
      { name: "description", content: "Doanh số, mục tiêu KPI và xếp hạng nhân viên Vietcasa." },
      { property: "og:title", content: "Dashboard Doanh số — Vietcasa" },
      { property: "og:description", content: "Doanh số, mục tiêu KPI và xếp hạng nhân viên Vietcasa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SalesDashboard,
});

function SalesDashboard() {
  const animation = useChartAnimation();
  const { filtered, scope, today, loading } = useFilteredRecords();
  const { employeeIds, period, sub } = useFilters();
  const { canManage } = useMe();
  const { data: targets = [], isLoading: targetsLoading, isError: targetsError } = useKpiTargets();
  const { data: allRecords = [] } = useRecords();
  const [year, setYear] = useState(today.getFullYear());
  const companyView = canManage && employeeIds === null;
  const costs = useMemo(() => costBreakdown(filtered), [filtered]);

  const s = useMemo(() => {
    // Sửa: Tính tổng DT thuần nhân viên + DT thuần công ty trên phiếu cho companyView
    const credit = companyView ? (r: any) => netRevenue(r) + companyRevenue(r) : netRevenue;
    const sales = filtered.reduce((a, r) => a + credit(r), 0);
    const target = companyView ? periodKpi(targets, null, period, today, 0, sub) : scope.reduce((a, e) => a + periodKpi(targets, e.id, period, today, e.monthly_target, sub), 0);
    const perEmp = scope
      .map((e) => {
        const rs = filtered.filter((r) => r.employee_id === e.id);
        const sales = rs.reduce((a, r) => a + netRevenue(r), 0);
        const target = periodKpi(targets, e.id, period, today, e.monthly_target, sub);
        return { name: e.full_name.split(" ").slice(-2).join(" "), full: e.full_name, sales, target, count: rs.length, pct: target > 0 ? (sales / target) * 100 : 0 };
      })
      .sort((a, b) => b.sales - a.sales);
    return { sales, target, perEmp, trend: buildTrend(filtered, period, today, credit, sub) };
  }, [filtered, scope, period, sub, today, targets, companyView]);

  const annual = useMemo(() => {
    const ids = new Set(scope.map((e) => e.id));
    const records = allRecords.filter((r) => Number(r.record_date.slice(0, 4)) === year && (companyView || ids.has(r.employee_id)));
    const months = Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      // Sửa: Cộng gộp DT thuần NV + DT thuần CT khi xem chế độ Tổng công ty
      const sales = records.filter((r) => Number(r.record_date.slice(5, 7)) === month).reduce((a, r) => a + (companyView ? (netRevenue(r) + companyRevenue(r)) : netRevenue(r)), 0);
      const target = companyView ? monthlyKpi(targets, null, year, month) : scope.reduce((a, e) => a + monthlyKpi(targets, e.id, year, month, e.monthly_target), 0);
      return { label: `T${month}`, sales, target };
    });
    const sales = months.reduce((sum, m) => sum + m.sales, 0);
    const target = months.reduce((sum, m) => sum + m.target, 0);
    const pct = target > 0 ? (sales / target) * 100 : 0;
    return { months, sales, target, pct, pie: [{ name: "Đã đạt", value: Math.max(sales, 0) }, { name: "Còn thiếu", value: Math.max(target - Math.max(sales, 0), 0) }] };
  }, [allRecords, year, companyView, scope, targets]);

  const pct = s.target > 0 ? (s.sales / s.target) * 100 : 0;
  const status = kpiStatus(pct);

  // So sánh kỳ đang chọn với kỳ liền trước và cùng kỳ năm trước (theo đúng bộ lọc Tuần/Tháng/Quý/Năm).
  // Dùng toàn bộ phiếu trong phạm vi nhân viên (không lọc kỳ) để còn dữ liệu kỳ trước mà đối chiếu.
  const compare = useMemo(() => {
    const ids = new Set(scope.map((e) => e.id));
    const rows = allRecords.filter((r) => ids.has(r.employee_id));
    // Sửa: Sử dụng credit đã tính gộp để so sánh kỳ
    return comparePeriods(rows, period, today, sub, companyView ? (r: any) => netRevenue(r) + companyRevenue(r) : netRevenue);
  }, [allRecords, scope, period, today, sub, companyView]);

  const display = useMemo(() => {
    const grossTrend = buildTrend(filtered, period, today, (r) => r.gross, sub);
    const countTrend = buildTrend(filtered, period, today, () => 1, sub);
    const trend = grossTrend.map((point) => ({ label: point.label, gross: point.value, net: s.trend.find((p) => p.label === point.label)?.value ?? 0 }));
    const group = (key: "customer" | "project" | "nature") => {
      const totals = new Map<string, number>();
      for (const record of filtered) {
        const name = key === "nature" ? NATURE_LABELS[record.nature as keyof typeof NATURE_LABELS] ?? record.nature : record[key].trim();
        const label = name || "Chưa phân loại";
        // Công trình/Khách hàng: tổng DT thuần nhân viên + DT thuần công ty; loại phiếu giữ doanh số gốc.
        const amount = key === "nature" ? record.gross : netRevenue(record) + companyRevenue(record);
        totals.set(label, (totals.get(label) ?? 0) + amount);
      }
      return [...totals].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    };
    return { grossTrend, countTrend, trend, customers: group("customer"), projects: group("project"), groups: group("nature") };
  }, [filtered, period, sub, today, s.trend]);
  const scopeLabel = companyView ? "Tổng công ty" : scope.length === 1 ? scope[0]?.full_name : `${scope.length} nhân viên`;
  const netLabel = companyView ? "DT thuần Công ty" : "DT thuần nhân viên";

  return (
    <DashboardFrame
      title="Dashboard Doanh thu"
      subtitle={`${scopeLabel} · ${PERIOD_LABELS[period]}${period === "week" ? " (Thứ 2 – Thứ 7)" : ""}`}
      today={today}
      headerAction={
        <ExportReportButton
          onExport={(format, range) => {
            if (!range) {
              return exportSalesReport(format, {
                scopeLabel: scopeLabel ?? "Tổng công ty",
                periodLabel: PERIOD_LABELS[period],
                netLabel,
                gross: costs.gross,
                net: s.sales,
                count: filtered.length,
                target: s.target,
                pct,
                status: KPI_STATUS_LABELS[status],
                perEmp: s.perEmp,
              });
            }
            // Khoảng ngày tùy chỉnh: lọc phiếu trong phạm vi nhân viên theo ngày phiếu, KPI chia theo ngày.
            const ids = new Set(scope.map((e) => e.id));
            const rows = allRecords.filter((r) => (companyView || ids.has(r.employee_id)) && inDateRange(r.record_date, range));
            // Sửa: Hàm tính toán gộp cho Export khi lọc ngày tuỳ chỉnh
            const credit = companyView ? (r: any) => netRevenue(r) + companyRevenue(r) : netRevenue;
            const net = rows.reduce((a, r) => a + credit(r), 0);
            const target = companyView ? rangeKpi(targets, null, range) : scope.reduce((a, e) => a + rangeKpi(targets, e.id, range, e.monthly_target), 0);
            const rpct = target > 0 ? (net / target) * 100 : 0;
            const perEmp = scope
              .map((e) => {
                const rs = rows.filter((r) => r.employee_id === e.id);
                const sales = rs.reduce((a, r) => a + netRevenue(r), 0);
                const t = rangeKpi(targets, e.id, range, e.monthly_target);
                return { name: e.full_name, sales, target: t, count: rs.length, pct: t > 0 ? (sales / t) * 100 : 0 };
              })
              .sort((a, b) => b.sales - a.sales);
            return exportSalesReport(format, {
              scopeLabel: scopeLabel ?? "Tổng công ty",
              periodLabel: dateRangeLabel(range),
              netLabel,
              gross: rows.reduce((a, r) => a + r.gross, 0),
              net,
              count: rows.length,
              target,
              pct: rpct,
              status: KPI_STATUS_LABELS[kpiStatus(rpct)],
              perEmp,
            });
          }}
        />
      }
    >
      {targetsError && <p className="text-destructive">Không tải được KPI. Vui lòng thử lại.</p>}
      {loading || targetsLoading ? <p className="py-12 text-muted-foreground">Đang tải dữ liệu...</p> : <>
        <DashboardHero label="Tổng quan doanh thu">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase">{netLabel} · {PERIOD_LABELS[period]}</p>
            <p data-testid="revenue-total" className="mt-3 break-words text-3xl font-bold tabular-nums sm:text-4xl">{<AnimatedNumber value={s.sales} />}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2"><TrendBadge data={s.trend} compare={compare ? { current: compare.current, base: compare.previous, title: `${compare.currentLabel} so với ${compare.previousLabel}` } : undefined} /><span
