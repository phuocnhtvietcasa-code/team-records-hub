import { describe, expect, it } from "vitest";
import { allocateDepositForRecord, allocationReplacementAfterStatusNormalization, canWriteEmployeeRecord, companyNet, comparePeriods, deltaPct, costBreakdown, debtAmount, depositAppliedForRecord, formCompanyNet, formEmployeeNet, kpiStatus, normalizeDepositKey, readableEmployees, recordScopeEmployees, selectedEmployees, canWriteRecords, companyRevenue, daysOwed, debtWarning, formatMoneyInput, monthlyKpi, netBeforeAllocation, netRevenue, normalizeDebtStatus, normalizeDebtStatusAfterDeposit, outstanding, parseMoneyInput, periodKpi, positiveRemainingDebtRecords, remainingDebt, remainingDebtAfterDeposit, sumRemainingDebt, type CustomerDeposit, type DepositAllocation } from "./finance";

const base = {
  gross: 100_000_000,
  discount: 5_000_000,
  accessories: 3_000_000,
  vat: 8_000_000,
  kts_commission: 2_000_000,
  project_cost: 4_000_000,
  nature: "ca_nhan",
  deposit: 30_000_000,
  debt_status: "coc_30",
};
const today = new Date(2026, 9, 25);

const ledgerRecord = {
  id: "r1", voucher_no: "P001", customer: "Khách A", project: "Dự án A",
  gross: 50_000_000, discount: 0, vat: 0, deposit: 0, payment_amount: 0, debt_status: "dang_tru_coc",
};
const walletDeposit = (id: string, amount: number, deposit_date = "2026-10-01"): CustomerDeposit => ({
  id, customer_name: "Khách A", project_name: "Dự án A", normalized_key: "khách a||dự án a",
  staff_name: "Nhân viên A", staff_id: "e1", amount, refunded_amount: 0, deposit_date, note: "", created_at: "", updated_at: "",
});

describe("team, selection and cost rules", () => {
  const leader = { id: "L", team: "A", team_role: "leader" };
  const members = [leader, { id: "A1", team: "A", team_role: "member" }, { id: "B1", team: "B", team_role: "member" }];
  it("staff dashboard shows only own employee, even for team leaders", () => {
    expect(readableEmployees(members, "staff", leader).map(e => e.id)).toEqual(["L"]);
  });
  it("member sees only own employee", () => {
    expect(readableEmployees(members, "staff", members[1]).map(e => e.id)).toEqual(["A1"]);
  });
  it("admin and manager dashboards see the whole company", () => {
    expect(readableEmployees(members, "admin", null).map(e => e.id)).toEqual(["L", "A1", "B1"]);
    expect(readableEmployees(members, "manager", null).map(e => e.id)).toEqual(["L", "A1", "B1"]);
  });
  it("records list: admin sees all, manager sees own team, staff sees own", () => {
    expect(recordScopeEmployees(members, "admin", null).map(e => e.id)).toEqual(["L", "A1", "B1"]);
    expect(recordScopeEmployees(members, "manager", leader).map(e => e.id)).toEqual(["L", "A1"]);
    expect(recordScopeEmployees(members, "staff", members[1]).map(e => e.id)).toEqual(["A1"]);
  });
  it("manager without a team sees only own records", () => {
    expect(recordScopeEmployees(members, "manager", { id: "M", team: "", team_role: "member" }).map(e => e.id)).toEqual([]);
    expect(recordScopeEmployees([...members, { id: "M", team: "", team_role: "member" }], "manager", { id: "M", team: "", team_role: "member" }).map(e => e.id)).toEqual(["M"]);
  });
  it("multi-select includes only selected employees without duplicates", () => {
    expect(selectedEmployees(members, ["L", "B1", "L"]).map(e => e.id)).toEqual(["L", "B1"]);
    expect(selectedEmployees(members, [])).toEqual([]);
    expect(selectedEmployees(members, null)).toEqual(members);
  });
  it("all five costs use gross rather than allocated net", () => {
    const result = costBreakdown([base, { ...base, nature: "cong_ty" }]);
    expect(result.gross).toBe(200_000_000);
    expect(result.items.map(i => [i.amount, i.pct])).toEqual([[10_000_000, 5], [6_000_000, 3], [16_000_000, 8], [4_000_000, 2], [8_000_000, 4]]);
    expect(result.total).toBe(44_000_000);
  });
  it("zero gross never gives an infinite cost percentage", () => {
    expect(costBreakdown([{ ...base, gross: 0 }]).items.map(i => i.pct)).toEqual([0, 0, 0, 0, 0]);
  });
  it("only admin can delete or edit a record", () => {
    expect(canWriteEmployeeRecord("staff", "L", "A1")).toBe(false);
    expect(canWriteEmployeeRecord("staff", "L", "L")).toBe(false);
    expect(canWriteEmployeeRecord("manager", "L", "L")).toBe(false);
    expect(canWriteEmployeeRecord("admin", "L", "A1")).toBe(true);
  });
});

describe("standalone deposit ledger calculations", () => {
  it("normalizes customer and project whitespace independently before joining", () => {
    expect(normalizeDepositKey("  Khách   A  ", " Công   trình B ")).toBe("khách a||công trình b");
  });
  it("a held customer deposit does not reduce invoice debt without an allocation", () => {
    const allocations: DepositAllocation[] = [];
    expect(depositAppliedForRecord(ledgerRecord.id, allocations)).toBe(0);
    expect(remainingDebtAfterDeposit(ledgerRecord, depositAppliedForRecord(ledgerRecord.id, allocations))).toBe(50_000_000);
  });
  it("keeps a shared customer/project deposit in one wallet instead of duplicating it per invoice", async () => {
    const { depositWalletSummaries } = await import("./debt-details");
    const second = { ...ledgerRecord, id: "r2", voucher_no: "P002" };
    const rows = [ledgerRecord, second].map((r) => ({ ...r, employee_id: "e1", record_date: "2026-10-01", due_date: "2026-11-01", created_at: "", created_by: null, accessories: 0, kts_commission: 0, project_cost: 0, nature: "ca_nhan" })) as never;
    const wallets = depositWalletSummaries([walletDeposit("d1", 20_000_000)], [], rows);
    expect(wallets).toHaveLength(1);
    expect(wallets[0]?.available_balance).toBe(20_000_000);
    expect(wallets[0]?.deposit_count).toBe(1);
  });
  it("sums separate same-value deposits for the same customer/project", async () => {
    const { depositWalletSummaries } = await import("./debt-details");
    const row = { ...ledgerRecord, employee_id: "e1", record_date: "2026-10-01", due_date: "2026-11-01", created_at: "", created_by: null, accessories: 0, kts_commission: 0, project_cost: 0, nature: "ca_nhan" } as never;
    const wallets = depositWalletSummaries([walletDeposit("d1", 20_000_000), walletDeposit("d2", 20_000_000, "2026-10-02")], [], [row]);
    expect(wallets[0]?.available_balance).toBe(40_000_000);
    expect(wallets[0]?.deposit_count).toBe(2);
  });
  it("allocates FIFO, clears a sufficient invoice balance, and leaves the wallet remainder visible", async () => {
    const { depositWalletSummaries } = await import("./debt-details");
    const record = { ...ledgerRecord, gross: 50_000_000 };
    const deposits = [walletDeposit("older", 30_000_000), walletDeposit("newer", 50_000_000, "2026-10-02")];
    const plan = allocateDepositForRecord(record, deposits, []);
    expect(plan).toEqual([{ deposit_id: "older", applied_amount: 30_000_000 }, { deposit_id: "newer", applied_amount: 20_000_000 }]);
    expect(remainingDebtAfterDeposit(record, plan.reduce((sum, item) => sum + item.applied_amount, 0))).toBe(0);
    const allocations = plan.map((item) => ({ ...item, id: item.deposit_id, sales_record_id: record.id })) as DepositAllocation[];
    const fullRecord = { ...record, employee_id: "e1", record_date: "2026-10-01", due_date: "2026-11-01", created_at: "", created_by: null, accessories: 0, kts_commission: 0, project_cost: 0, nature: "ca_nhan" } as never;
    expect(depositWalletSummaries(deposits, allocations, [fullRecord])[0]?.available_balance).toBe(30_000_000);
  });
  it("re-saving the same invoice replaces its own allocation in the available calculation", () => {
    const deposit = walletDeposit("d1", 80_000_000);
    const current = [{ id: "a1", deposit_id: "d1", sales_record_id: "r1", applied_amount: 50_000_000 }] as DepositAllocation[];
    expect(allocateDepositForRecord(ledgerRecord, [deposit], current)).toEqual([{ deposit_id: "d1", applied_amount: 50_000_000 }]);
  });
  it("does not allocate a wallet when the normalized customer is empty", () => {
    expect(allocateDepositForRecord({ ...ledgerRecord, customer: " \t\n " }, [walletDeposit("d1", 20_000_000)], [])).toEqual([]);
  });
  it("preserves a 20M allocation when 30M final cash normalizes status to fully paid", () => {
    const record = { ...ledgerRecord, payment_amount: 30_000_000 };
    const existing = [{ id: "a1", deposit_id: "d1", sales_record_id: record.id, applied_amount: 20_000_000 }] as DepositAllocation[];
    const status = normalizeDebtStatusAfterDeposit(record, depositAppliedForRecord(record.id, existing));
    expect(status).toBe("thanh_toan_du");
    expect(allocationReplacementAfterStatusNormalization(status, existing)).toEqual([{ deposit_id: "d1", applied_amount: 20_000_000 }]);
  });
});

describe("finance rules", () => {
  it.each([0, null, undefined, ""])("empty accessories and VAT (%s) safely become zero everywhere", (empty) => {
    const r = { ...base, gross: "100000000", discount: "5000000", accessories: empty, vat: empty, kts_commission: "2000000", project_cost: "4000000", nature: "cong_ty" };
    expect(netRevenue(r)).toBe(44_500_000);
    expect(companyRevenue(r)).toBe(44_500_000);
    expect(formEmployeeNet(r)).toBe(44_500_000);
    expect(formCompanyNet(r)).toBe(44_500_000);
  });
  it("missing or invalid monetary inputs never produce NaN", () => {
    expect(netRevenue({})).toBe(0);
    expect(companyRevenue({ nature: "cong_ty", gross: "invalid", discount: NaN, accessories: Infinity })).toBe(0);
  });
  it("net revenue for individual keeps full amount", () => {
    expect(netRevenue(base)).toBe(86_000_000);
  });
  it("form employee net skips VAT while every other component stays", () => {
    expect(formEmployeeNet(base)).toBe(86_000_000);
    expect(formEmployeeNet({ ...base, nature: "cong_ty" })).toBe(43_000_000);
    expect(formEmployeeNet({ ...base, vat: 0 })).toBe(netRevenue({ ...base, vat: 0 }));
  });
  it("form company net skips VAT while every other component stays", () => {
    // (100 - 5 - 3 - 2 - 4) / 2 = 43tr everywhere, without VAT deduction.
    expect(formCompanyNet({ ...base, nature: "cong_ty" })).toBe(43_000_000);
    expect(companyRevenue({ ...base, nature: "cong_ty" })).toBe(43_000_000);
    expect(formCompanyNet(base)).toBe(0);
    expect(formCompanyNet({ ...base, nature: "cong_ty", vat: 0 })).toBe(companyRevenue({ ...base, nature: "cong_ty", vat: 0 }));
  });
  it("net revenue for company is halved", () => {
    expect(netRevenue({ ...base, nature: "cong_ty" })).toBe(43_000_000);
  });
  it("debt = gross - discount + vat", () => {
    expect(debtAmount(base)).toBe(103_000_000);
    expect(debtAmount({ ...base, discount: 0, vat: 0 })).toBe(100_000_000);
  });
  it("remaining debt = debt - deposit - user-entered payment", () => {
    expect(remainingDebt({ ...base, payment_amount: 10_000_000 })).toBe(63_000_000);
  });
  it("keeps remaining debt signed regardless of the paid status label", () => {
    expect(remainingDebt({ ...base, payment_amount: 10_000_000, debt_status: "thanh_toan_du" })).toBe(63_000_000);
  });
  it("remaining debt preserves negative differences and defaults missing payments to zero", () => {
    expect(remainingDebt({ ...base, payment_amount: 110_000_000 })).toBe(-37_000_000);
    expect(remainingDebt(base)).toBe(73_000_000);
  });
  it("uses the signed balance for real overpayments regardless of status", () => {
    const overpaid = { ...base, gross: 10, discount: 0, vat: 0, deposit: 4, payment_amount: 8 };
    expect(remainingDebt({ ...overpaid, debt_status: "thanh_toan_1_phan" })).toBe(-2);
    expect(remainingDebt({ ...overpaid, debt_status: "thua_tien" })).toBe(-2);
  });
  it("returns zero when deposits and payments exactly equal debt", () => {
    expect(remainingDebt({ ...base, gross: 10, discount: 0, vat: 0, deposit: 4, payment_amount: 6, debt_status: "thanh_toan_du" })).toBe(0);
  });
  it("does not turn an unpaid balance negative from the thua-tien label alone", () => {
    expect(remainingDebt({ ...base, gross: 10, discount: 0, vat: 0, deposit: 2, payment_amount: 3, debt_status: "thua_tien" })).toBe(5);
  });
  it("derives debt status only from the signed balance", () => {
    const amounts = { ...base, gross: 10, discount: 0, vat: 0, deposit: 4, payment_amount: 8 };
    expect(normalizeDebtStatus({ ...amounts, debt_status: "thanh_toan_1_phan" })).toBe("thua_tien");
    expect(normalizeDebtStatus({ ...amounts, payment_amount: 6, debt_status: "chua_thanh_toan" })).toBe("thanh_toan_du");
    expect(normalizeDebtStatus({ ...amounts, payment_amount: 3, debt_status: "thua_tien" })).toBe("thanh_toan_1_phan");
    expect(normalizeDebtStatus({ ...amounts, gross: 0, discount: 0, vat: 0, deposit: 0, payment_amount: 0, debt_status: "chua_thanh_toan" })).toBe("chua_thanh_toan");
  });
  it("sums mixed and multiple real overpayments, including net-negative groups", () => {
    const rows = [
      { ...base, gross: 50, discount: 0, vat: 0, deposit: 0, payment_amount: 0 },
      { ...base, gross: 10, discount: 0, vat: 0, deposit: 4, payment_amount: 8 },
      { ...base, gross: 15, discount: 0, vat: 0, deposit: 5, payment_amount: 15 },
    ];
    expect(rows.map(remainingDebt)).toEqual([50, -2, -5]);
    expect(sumRemainingDebt(rows)).toBe(43);
    expect(sumRemainingDebt(rows.slice(1))).toBe(-7);
  });
  it("excludes zero and negative balances from unpaid rows", () => {
    const positive = { ...base, gross: 10, discount: 0, vat: 0, deposit: 0, payment_amount: 0 };
    const zero = { ...positive, payment_amount: 10, debt_status: "thanh_toan_du" };
    const negative = { ...positive, payment_amount: 12, debt_status: "thua_tien" };
    expect(positiveRemainingDebtRecords([positive, zero, negative])).toEqual([positive]);
  });
  it("existing dashboard outstanding calculation stays unchanged", () => {
    expect(outstanding(base)).toBe(70_000_000);
  });
  it("fully paid has no outstanding and no days owed", () => {
    const r = { ...base, payment_amount: 73_000_000, debt_status: "thanh_toan_du", record_date: "2026-10-01" };
    expect(outstanding(r)).toBe(0);
    expect(daysOwed(r, today)).toBeNull();
  });
  it("keeps a real overpayment safe and outside debt aging", () => {
    const r = { ...base, payment_amount: 80_000_000, due_date: "2026-10-20", record_date: "2026-10-01", debt_status: "thanh_toan_1_phan" };
    expect(r.deposit).toBeLessThan(r.gross);
    expect(debtWarning(r, today)).toBe("safe");
    expect(daysOwed(r, today)).toBeNull();
  });
  it("keeps an exactly paid balance safe and outside debt aging", () => {
    const r = { ...base, payment_amount: 73_000_000, due_date: "2026-10-20", record_date: "2026-10-01", debt_status: "chua_thanh_toan" };
    expect(r.deposit).toBeLessThan(r.gross);
    expect(debtWarning(r, today)).toBe("safe");
    expect(daysOwed(r, today)).toBeNull();
  });
  it("overdue when due date passed", () => {
    expect(debtWarning({ ...base, due_date: "2026-10-24" }, today)).toBe("overdue");
  });
  it("due soon when under 7 days left", () => {
    expect(debtWarning({ ...base, due_date: "2026-10-31" }, today)).toBe("soon");
  });
  it("safe when 7+ days left", () => {
    expect(debtWarning({ ...base, due_date: "2026-11-01" }, today)).toBe("safe");
  });
});

import { inPeriod, targetMonths, weekDays } from "./finance";
describe("week = Monday to Saturday", () => {
  const wed = new Date(2026, 9, 21); // Wed 21/10/2026
  it("includes Monday", () => expect(inPeriod("2026-10-19", "week", wed)).toBe(true));
  it("includes Saturday", () => expect(inPeriod("2026-10-24", "week", wed)).toBe(true));
  it("excludes Sunday", () => expect(inPeriod("2026-10-25", "week", wed)).toBe(false));
  it("excludes previous Saturday", () => expect(inPeriod("2026-10-17", "week", wed)).toBe(false));
  it("week target factor is 6/26", () => expect(targetMonths("week", wed)).toBeCloseTo(6 / 26));
  it("weekDays lists Mon..Sat", () => expect(weekDays(wed)).toEqual(["2026-10-19","2026-10-20","2026-10-21","2026-10-22","2026-10-23","2026-10-24"]));
});

describe("selectable week/month/quarter ranges", () => {
  const oct = new Date(2026, 9, 31); // Sat 31/10/2026
  it("week sub 1 covers days 1-7 of the month, still skipping Sunday", () => {
    expect(inPeriod("2026-10-01", "week", oct, 1)).toBe(true);
    expect(inPeriod("2026-10-04", "week", oct, 1)).toBe(false); // Chủ nhật
    expect(inPeriod("2026-10-08", "week", oct, 1)).toBe(false);
    expect(inPeriod("2026-10-08", "week", oct, 2)).toBe(true);
  });
  it("last week of month ends on the last day", () => {
    expect(inPeriod("2026-10-31", "week", oct, 5)).toBe(true);
    expect(inPeriod("2026-10-21", "week", oct, 5)).toBe(false);
  });
  it("month sub picks that month of the current year", () => {
    expect(inPeriod("2026-03-15", "month", oct, 3)).toBe(true);
    expect(inPeriod("2026-10-15", "month", oct, 3)).toBe(false);
    expect(inPeriod("2025-03-15", "month", oct, 3)).toBe(false);
  });
  it("quarter sub uses static ranges Q1..Q4", () => {
    expect(inPeriod("2026-01-01", "quarter", oct, 1)).toBe(true);
    expect(inPeriod("2026-03-31", "quarter", oct, 1)).toBe(true);
    expect(inPeriod("2026-04-01", "quarter", oct, 1)).toBe(false);
    expect(inPeriod("2026-12-31", "quarter", oct, 4)).toBe(true);
    expect(inPeriod("2026-09-30", "quarter", oct, 4)).toBe(false);
  });
  it("periodKpi follows the selected month and quarter", () => {
    const settings = [
      { employee_id: "A", target_year: 2026, period: "month", period_no: 3, amount: 900_000_000 },
      { employee_id: "A", target_year: 2026, period: "quarter", period_no: 2, amount: 3_000_000_000 },
    ];
    expect(periodKpi(settings, "A", "month", oct, 0, 3)).toBe(900_000_000);
    expect(periodKpi(settings, "A", "quarter", oct, 0, 2)).toBe(3_000_000_000);
  });
});

describe("selectable year range", () => {
  const oct = new Date(2026, 9, 31); // Sat 31/10/2026
  it("year sub picks the full selected year", () => {
    expect(inPeriod("2025-01-01", "year", oct, 2025)).toBe(true);
    expect(inPeriod("2025-12-31", "year", oct, 2025)).toBe(true);
    expect(inPeriod("2026-01-01", "year", oct, 2025)).toBe(false);
  });
  it("current year without sub still caps at today", () => {
    expect(inPeriod("2026-10-31", "year", oct)).toBe(true);
    expect(inPeriod("2026-11-01", "year", oct)).toBe(false);
    expect(inPeriod("2025-12-31", "year", oct)).toBe(false);
  });
  it("periodKpi uses the selected year's targets", () => {
    const settings = [
      { employee_id: "A", target_year: 2025, period: "year", period_no: 1, amount: 6_000_000_000 },
      { employee_id: "A", target_year: 2026, period: "year", period_no: 1, amount: 8_000_000_000 },
    ];
    expect(periodKpi(settings, "A", "year", oct, 0, 2025)).toBeCloseTo(6_000_000_000);
    expect(periodKpi(settings, "A", "year", oct, 0, 2026)).toBeCloseTo(8_000_000_000);
  });
  it("targetMonths: selected past year counts 12 months, current year counts elapsed months", () => {
    expect(targetMonths("year", oct, 2025)).toBe(12);
    expect(targetMonths("year", oct, 2026)).toBe(10);
    expect(targetMonths("year", oct)).toBe(10);
  });
});

describe("online sales and KPI rules", () => {
  it("parses formatted 1.000.000 into a numeric million", () => {
    expect(parseMoneyInput("1.000.000")).toBe(1_000_000);
    expect(formatMoneyInput("1000000")).toBe("1.000.000");
    expect(parseMoneyInput("")).toBe(0);
  });
  it("manager and staff cannot write records", () => {
    expect(canWriteRecords("manager")).toBe(false);
    expect(canWriteRecords("staff")).toBe(false);
  });
  it("only admin retains record writes", () => {
    expect(canWriteRecords("admin")).toBe(true);
  });
  it("splits company net exactly equally without using gross", () => {
    const r = { ...base, nature: "cong_ty" };
    expect(companyRevenue(r)).toBe(43_000_000);
    expect(netRevenue(r)).toBe(43_000_000);
    expect(companyRevenue(r) + netRevenue(r)).toBe(netBeforeAllocation(r));
  });
  it("individual net belongs only to employee", () => {
    expect(netRevenue(base)).toBe(86_000_000);
    expect(companyRevenue(base)).toBe(0);
  });
  it("dashboard company total = full net of every record, individual and company alike", () => {
    expect(companyNet(base)).toBe(86_000_000);
    expect(companyNet({ ...base, nature: "cong_ty" })).toBe(86_000_000);
    expect(companyNet(base)).toBe(netBeforeAllocation(base));
  });
  it("KPI status: under 70% Chưa đạt, 70-99% Sắp đạt, 100%+ Đã đạt", () => {
    expect(kpiStatus(0)).toBe("missed");
    expect(kpiStatus(69.9)).toBe("missed");
    expect(kpiStatus(70)).toBe("near");
    expect(kpiStatus(99.9)).toBe("near");
    expect(kpiStatus(100)).toBe("achieved");
    expect(kpiStatus(140)).toBe("achieved");
  });
  const targets = [
    { employee_id: "A", target_year: 2026, period: "year", period_no: 1, amount: 8_000_000_000 },
    { employee_id: null, target_year: 2026, period: "year", period_no: 1, amount: 25_000_000_000 },
  ];
  it("employee annual 8 billion stays independent from company 25 billion", () => {
    expect(periodKpi(targets, "A", "year", today)).toBeCloseTo(8_000_000_000);
    expect(periodKpi(targets, null, "year", today)).toBeCloseTo(25_000_000_000);
  });
  it("quarter and month settings override only their own periods", () => {
    const settings = [...targets,
      { employee_id: "A", target_year: 2026, period: "quarter", period_no: 1, amount: 3_000_000_000 },
      { employee_id: "A", target_year: 2026, period: "month", period_no: 2, amount: 2_000_000_000 },
    ];
    expect(monthlyKpi(settings, "A", 2026, 1)).toBe(1_000_000_000);
    expect(monthlyKpi(settings, "A", 2026, 2)).toBe(2_000_000_000);
    expect(monthlyKpi(settings, "A", 2026, 4)).toBeCloseTo(8_000_000_000 / 12);
    expect(monthlyKpi(settings, "A", 2027, 1)).toBe(0);
  });
});

describe("period comparison", () => {
  const rows = [
    { record_date: "2026-10-20", value: 100 }, // tháng hiện tại
    { record_date: "2026-09-15", value: 50 },  // tháng trước
    { record_date: "2025-10-10", value: 80 },  // cùng kỳ năm trước
    { record_date: "2026-08-05", value: 40 },  // quý trước
    { record_date: "2025-12-20", value: 60 },  // quý 4 năm trước
    { record_date: "2024-06-01", value: 70 },  // năm 2024
  ];
  const val = (r: { value: number }) => r.value;
  it("month view compares with previous month and same month last year", () => {
    const c = comparePeriods(rows, "month", today, null, val)!;
    expect(c.current).toBe(100);
    expect(c.previous).toBe(50);
    expect(c.yoy).toBe(80);
    expect(c.currentLabel).toBe("Tháng 10");
    expect(c.previousLabel).toBe("Tháng 9");
    expect(c.yoyLabel).toBe("Tháng 10");
  });
  it("explicit quarter compares with previous quarter and same quarter last year", () => {
    const c = comparePeriods(rows, "quarter", today, 4, val)!;
    expect(c.current).toBe(100); // Q4/2026
    expect(c.previous).toBe(90); // Q3/2026 = 50 + 40
    expect(c.yoy).toBe(140); // Q4/2025 trọn quý = 80 + 60
    expect(c.previousLabel).toBe("Quý 3");
  });
  it("explicit year compares with the year before for both references", () => {
    const c = comparePeriods(rows, "year", today, 2025, val)!;
    expect(c.current).toBe(140); // 2025 = 80 + 60
    expect(c.previous).toBe(70); // 2024
    expect(c.yoy).toBe(70); // 2024
    expect(c.currentLabel).toBe("Năm 2025");
  });
  it("all period has no comparison", () => {
    expect(comparePeriods(rows, "all", today, null, val)).toBeNull();
  });
  it("deltaPct is null when the base is zero", () => {
    expect(deltaPct(100, 0)).toBeNull();
    expect(deltaPct(150, 100)).toBe(50);
    expect(deltaPct(50, 100)).toBe(-50);
  });
});

describe("custom export date range", () => {
  it("keeps only records within the inclusive range", async () => {
    const { inDateRange } = await import("./finance");
    const r = { from: "2026-03-05", to: "2026-03-10" };
    expect(["2026-03-04", "2026-03-05", "2026-03-10", "2026-03-11"].map((d) => inDateRange(d, r))).toEqual([false, true, true, false]);
  });
  it("prorates monthly KPI by days in the range", async () => {
    const { rangeKpi } = await import("./finance");
    expect(rangeKpi([], "e", { from: "2026-04-01", to: "2026-04-15" }, 30_000_000)).toBeCloseTo(15_000_000);
    expect(rangeKpi([], "e", { from: "2026-01-01", to: "2026-02-28" }, 31_000_000)).toBeCloseTo(62_000_000);
  });
  it("labels the range in Vietnamese date order", async () => {
    const { dateRangeLabel } = await import("./finance");
    expect(dateRangeLabel({ from: "2026-03-05", to: "2026-03-10" })).toBe("05/03/2026 – 10/03/2026");
  });
});

describe("director role", () => {
  const emps = [
    { id: "a", team: "T1", team_role: "member" },
    { id: "b", team: "T2", team_role: "member" },
  ];
  it("sees every employee but cannot write", async () => {
    const f = await import("./finance");
    expect(f.readableEmployees(emps, "director", emps[0]).length).toBe(2);
    expect(f.recordScopeEmployees(emps, "director", emps[0]).length).toBe(2);
    expect(f.canWriteRecords("director")).toBe(false);
  });
});
