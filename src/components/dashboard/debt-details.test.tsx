import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { DebtDetails } from "./debt-details";
import type { SalesRecord } from "@/lib/data";
import { depositWalletSummaries } from "@/lib/debt-details";

afterEach(cleanup);
const record: SalesRecord = {
  id: "r1", voucher_no: "P001", employee_id: "e1", customer: "Khách A", project: "",
  record_date: "2026-10-30", due_date: "2026-11-30", created_at: "", created_by: null,
  gross: 100_000_000, deposit: 30_000_000, payment_amount: 10_000_000,
  discount: 0, accessories: 0, vat: 0, kts_commission: 0, project_cost: 0,
  nature: "ca_nhan", debt_status: "thanh_toan_1_phan",
};

function renderDebt(ui: React.ReactNode, allocations: unknown[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["customer-deposits"], []);
  client.setQueryData(["deposit-allocations"], allocations);
  client.setQueryData(["records"], []);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

it("voucher action opens the corresponding record without enabling writes", () => {
  renderDebt(<DebtDetails records={[record]} employees={[]} empMap={new Map()} />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: /Chưa thanh toán/ }), { button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "Xem phiếu P001" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByLabelText("Tiền khách thanh toán thực tế")).toHaveValue("10.000.000");
  expect(within(dialog).getByLabelText("Tiền khách thanh toán thực tế")).toBeDisabled();
  expect(within(dialog).getByLabelText("Tiền cọc theo dõi")).toHaveValue("30.000.000");
});

it("unpaid tab footer sums debt using applied allocations, not tracking deposits", () => {
  const second: SalesRecord = { ...record, id: "r2", voucher_no: "P002", gross: 50_000_000, deposit: 25_000_000, payment_amount: 0 };
  const allocations = [{ id: "a1", deposit_id: "d1", sales_record_id: "r1", applied_amount: 20_000_000 }];
  renderDebt(<DebtDetails records={[record, second]} employees={[]} empMap={new Map()} />, allocations);
  fireEvent.mouseDown(screen.getByRole("tab", { name: /Chưa thanh toán/ }), { button: 0 });
  // P001: 100 - 10 - 20; P002: 50 - 0. Legacy deposit columns are not ledger applications.
  expect(screen.getByTestId("debt-footer-total").textContent).toContain("120.000.000");
});

it("preserves full wallet totals and pending links when filtered to one employee", () => {
  const second: SalesRecord = { ...record, id: "r2", employee_id: "e2", voucher_no: "P002", gross: 100, payment_amount: 0 };
  const deposits = [
    { id: "d1", customer_name: "Khách A", project_name: "", normalized_key: "khách a||", staff_id: "e1", staff_name: "NV 1", amount: 100, refunded_amount: 0, deposit_date: "2026-10-01", note: "", created_at: "", updated_at: "" },
    { id: "d2", customer_name: "Khách A", project_name: "", normalized_key: "khách a||", staff_id: "e2", staff_name: "NV 2", amount: 50, refunded_amount: 0, deposit_date: "2026-10-02", note: "", created_at: "", updated_at: "" },
  ];
  const allocations = [{ id: "a1", deposit_id: "d2", sales_record_id: "r2", applied_amount: 40 }];
  const [wallet] = depositWalletSummaries(deposits, allocations, [record], [record, second], ["e1"]);
  expect(wallet).toMatchObject({ total_deposited: 150, total_allocated: 40, available_balance: 110, pending_record_codes: ["P002"] });
});

it("includes an unlinked deposit with no staff when employee scope is unfiltered", () => {
  const deposit = { id: "d1", customer_name: "Khách A", project_name: "", normalized_key: "khách a||", staff_id: null, staff_name: null, amount: 100, refunded_amount: 0, deposit_date: "2026-10-01", note: "", created_at: "", updated_at: "" };
  const wallets = depositWalletSummaries([deposit], [], [], [], undefined);
  expect(wallets).toHaveLength(1);
  expect(wallets[0]).toMatchObject({ staff_id: null, total_deposited: 100, available_balance: 100 });
});
