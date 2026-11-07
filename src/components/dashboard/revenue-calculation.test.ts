import { expect, it } from "vitest";
import { companyRevenue, comparePeriods, netRevenue } from "@/lib/finance";
import { buildTrend } from "./trend";

it("dashboard trends and comparison totals use the same employee/company shares as voucher forms", () => {
  const rows = [
    { record_date: "2026-11-06", gross: "100000000", discount: "5000000", accessories: null, vat: "8000000", nature: "cong_ty" },
    { record_date: "2026-11-06", gross: "100000000", discount: "5000000", accessories: undefined, vat: "", nature: "ca_nhan" },
  ];
  const today = new Date(2026, 10, 6);
  expect(buildTrend(rows, "month", today, netRevenue, 11)).toEqual([{ label: "06/11", value: 142_500_000 }]);
  expect(buildTrend(rows, "month", today, companyRevenue, 11)).toEqual([{ label: "06/11", value: 47_500_000 }]);
  expect(comparePeriods(rows, "month", today, 11, netRevenue)?.current).toBe(142_500_000);
  expect(comparePeriods(rows, "month", today, 11, companyRevenue)?.current).toBe(47_500_000);
});