import { describe, expect, it } from "vitest";
import { debtDetailLists, depositWalletSummaries } from "./debt-details";
import { grossPercentage, remainingDebt, remainingDebtAfterDeposit } from "./finance";
import type { SalesRecord } from "./data";
import type { CustomerDeposit, DepositAllocation } from "./finance";

const record: SalesRecord = {
  id: "deposit", voucher_no: "P001", employee_id: "e1", customer: "Khách A", project: "",
  record_date: "2026-10-30", due_date: "2026-11-30", created_at: "", created_by: null,
  gross: 100_000_000, deposit: 30_000_000, payment_amount: 10_000_000,
  discount: 0, accessories: 0, vat: 0, kts_commission: 0, project_cost: 0,
  nature: "ca_nhan", debt_status: "thanh_toan_1_phan",
};

const ledgerRecord: SalesRecord = {
  ...record, id: "ledger", voucher_no: "P002", customer: "Khách A", project: "Dự án A",
  gross: 50_000_000, deposit: 0, payment_amount: 0, debt_status: "dang_tru_coc",
};
const walletDeposit: CustomerDeposit = {
  id: "wallet", customer_name: "Khách A", project_name: "Dự án A", normalized_key: "khách a||dự án a",
  staff_name: "Nhân viên A", staff_id: "e1", amount: 20_000_000, refunded_amount: 0,
  deposit_date: "2026-10-01", note: "", created_at: "", updated_at: "",
};

describe("debt detail rules", () => {
  it("deposit percentage divides deposit by gross", () => {
    expect(grossPercentage(record.deposit, record.gross)).toBe(30);
  });
  it("debt percentage divides remaining debt by gross", () => {
    expect(grossPercentage(remainingDebt(record), record.gross)).toBe(60);
  });
  it("zero gross yields a finite zero percentage", () => {
    expect(grossPercentage(30_000_000, 0)).toBe(0);
  });
  it("lists active deposits, incomplete payments and entered or full payments", () => {
    const paid = { ...record, id: "paid", payment_amount: 70_000_000, debt_status: "thanh_toan_du" };
    const unpaid = { ...record, id: "unpaid", deposit: 0, payment_amount: 0, debt_status: "chua_thanh_toan" };
    const lists = debtDetailLists([record, paid, unpaid]);
    expect(lists.deposit.map((r) => r.id)).toEqual(["deposit"]);
    expect(lists.unpaid.map((r) => r.id)).toEqual(["deposit", "paid", "unpaid"]);
    expect(lists.paid.map((r) => r.id)).toEqual(["deposit", "paid"]);
    expect(lists.paid[0]?.payment_amount).toBe(10_000_000);
  });
  it("keeps overpaid rows separate from positive and zero unpaid rows", () => {
    const overpaid = { ...record, gross: 10, deposit: 0, payment_amount: 15, debt_status: "thua_tien" };
    const unpaid = { ...record, gross: 20, deposit: 0, payment_amount: 0, debt_status: "chua_thanh_toan" };
    const mislabeledPositive = { ...record, gross: 20, deposit: 0, payment_amount: 0, debt_status: "thua_tien" };
    const paid = { ...record, gross: 20, deposit: 0, payment_amount: 20, debt_status: "thanh_toan_du" };
    const zero = { ...record, gross: 0, deposit: 0, payment_amount: 0, debt_status: "chua_thanh_toan" };
    const lists = debtDetailLists([overpaid, unpaid, mislabeledPositive, paid, zero]);
    expect(lists.unpaid).toEqual([unpaid, mislabeledPositive]);
    expect(lists.overpaid).toEqual([overpaid]);
    expect(lists.paid).toEqual([paid, zero]);
  });
});

describe("active deposit wallet tab", () => {
  it("keeps a wallet visible after invoice status is Thanh toán đủ when held balance remains", () => {
    const paid = { ...ledgerRecord, debt_status: "thanh_toan_du", payment_amount: 50_000_000 };
    const lists = debtDetailLists([paid], [walletDeposit], []);
    expect(lists.paid.map((r) => r.id)).toEqual(["ledger"]);
    expect(lists.depositWallets).toHaveLength(1);
    expect(lists.depositWallets[0]?.available_balance).toBe(20_000_000);
  });

  it("locks a fully allocated wallet with pending invoice debt, then hides it after final payment", () => {
    const allocation: DepositAllocation = {
      id: "allocation", deposit_id: walletDeposit.id, sales_record_id: ledgerRecord.id,
      applied_amount: 20_000_000, created_at: "", updated_at: "",
    };
    const active = depositWalletSummaries([walletDeposit], [allocation], [ledgerRecord]);
    expect(active).toHaveLength(1);
    expect(active[0]?.available_balance).toBe(0);
    expect(active[0]?.pending_remaining_debt).toBe(30_000_000);
    expect(active[0]?.status_note).toContain("P002");
    expect(active[0]?.status_note).toContain("30.000.000");

    const fullyCollected = { ...ledgerRecord, payment_amount: 30_000_000, debt_status: "thanh_toan_du" };
    expect(remainingDebtAfterDeposit(fullyCollected, allocation.applied_amount)).toBe(0);
    expect(depositWalletSummaries([walletDeposit], [allocation], [fullyCollected])).toEqual([]);
  });

  it("uses unfiltered records for a locked wallet and includes wallet totals and staff", () => {
    const allocation: DepositAllocation = {
      id: "allocation", deposit_id: walletDeposit.id, sales_record_id: ledgerRecord.id,
      applied_amount: 20_000_000, created_at: "", updated_at: "",
    };
    const [wallet] = depositWalletSummaries([walletDeposit], [allocation], [], [ledgerRecord]);
    expect(wallet).toMatchObject({
      total_deposited: 20_000_000,
      total_refunded: 0,
      total_allocated: 20_000_000,
      staff_name: walletDeposit.staff_name,
      available_balance: 0,
    });
    expect(wallet?.status_note).toContain("30.000.000 đ");
  });
});
