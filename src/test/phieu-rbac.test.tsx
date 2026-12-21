import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PhieuPage } from "@/routes/_authenticated/phieu";
import { FilterProvider } from "@/lib/filters";
import { useMe, type Employee, type SalesRecord } from "@/lib/data";
import { useFilteredRecords } from "@/lib/use-filtered";

vi.mock("@/lib/data", () => ({
  useMe: vi.fn(),
  customerDepositsQuery: { queryKey: ["customer-deposits"], queryFn: async () => [] },
  depositAllocationsQuery: { queryKey: ["deposit-allocations"], queryFn: async () => [] },
  recordsQuery: { queryKey: ["records"], queryFn: async () => [] },
  replaceDepositAllocations: vi.fn(),
  upsertCustomerDeposit: vi.fn(),
  deleteCustomerDeposit: vi.fn(),
}));
vi.mock("@/lib/use-filtered", () => ({ useFilteredRecords: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const employee: Employee = {
  id: "e1",
  code: "00001",
  created_at: "",
  department: "",
  full_name: "Nhân viên A",
  monthly_target: 0,
  position: "",
  team: "T1",
  team_role: "member",
  user_id: "u1",
};

const record: SalesRecord = {
  id: "r1",
  voucher_no: "P001",
  employee_id: "e1",
  customer: "Khách A",
  project: "",
  record_date: "2026-10-30",
  due_date: "2026-11-30",
  created_at: "",
  created_by: null,
  gross: 100_000_000,
  deposit: 30_000_000,
  payment_amount: 10_000_000,
  discount: 0,
  accessories: 0,
  vat: 0,
  kts_commission: 0,
  project_cost: 0,
  nature: "ca_nhan",
  debt_status: "thanh_toan_1_phan",
};

function mockSession(role: "admin" | "manager" | "staff", records: SalesRecord[] = [record], employeeList: Employee[] = [employee]) {
  vi.mocked(useMe).mockReturnValue({
    me: { id: "u1", email: "u@x", role, employee },
    role,
    isAdmin: role === "admin",
    canManage: role === "admin" || role === "manager",
    canWrite: role === "admin",
  });
  vi.mocked(useFilteredRecords).mockReturnValue({
    filtered: records,
    scope: employeeList,
    availableEmployees: employeeList,
    listEmployees: employeeList,
    listScope: employeeList,
    listFiltered: records,
    listAllInPeriod: records,
    employees: employeeList,
    empMap: new Map(employeeList.map((item) => [item.id, item])),
    today: new Date("2026-10-31T00:00:00Z"),
    loading: false,
  });
}

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <FilterProvider>
        <PhieuPage />
      </FilterProvider>
    </QueryClientProvider>,
  );
}

describe("Phiếu doanh số: mọi vai trò xem được phiếu, chỉ Admin sửa/xóa", () => {
  afterEach(cleanup);

  it("Quản lý mở được phiếu và không thấy nút Lưu thay đổi hay Xóa", () => {
    mockSession("manager");
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Xem phiếu P001" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Tiền khách thanh toán thực tế")).toHaveValue("10.000.000");
    expect(within(dialog).getByLabelText("Tiền khách thanh toán thực tế")).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "Lưu thay đổi" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Xóa" })).toBeNull();
  });

  it("Nhân viên mở được phiếu của mình và cũng chỉ xem", () => {
    mockSession("staff");
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Xem phiếu P001" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Tiền khách thanh toán thực tế")).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "Lưu thay đổi" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Xóa" })).toBeNull();
  });

  it("Admin mở phiếu và thấy đủ nút Lưu thay đổi cùng Xóa", () => {
    mockSession("admin");
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Xem phiếu P001" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Tiền khách thanh toán thực tế")).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Xóa" })).toBeEnabled();
  });

  it("defaults to latest date and toggles every sortable column", () => {
    const employeeB = { ...employee, id: "e2", full_name: "Nhân viên B" };
    const p002 = { ...record, id: "r2", voucher_no: "P002", customer: "Khách B", gross: 200, record_date: "2026-10-29" };
    const p010 = { ...record, id: "r10", voucher_no: "P010", employee_id: "e2", customer: "Khách A", gross: 100, record_date: "2026-10-30" };
    mockSession("manager", [p010, p002], [employee, employeeB]);
    renderPage();
    const voucherOrder = () => screen.getAllByRole("button", { name: /^Xem phiếu / }).map((button) => button.textContent);

    expect(voucherOrder()).toEqual(["P010", "P002"]);
    fireEvent.click(screen.getByRole("button", { name: "Số phiếu" }));
    expect(voucherOrder()).toEqual(["P002", "P010"]);
    fireEvent.click(screen.getByRole("button", { name: "Số phiếu" }));
    expect(voucherOrder()).toEqual(["P010", "P002"]);
    const cases = [
      { header: "Ngày", ascending: ["P002", "P010"], descending: ["P010", "P002"] },
      { header: "Nhân viên", ascending: ["P002", "P010"], descending: ["P010", "P002"] },
      { header: "Khách hàng", ascending: ["P010", "P002"], descending: ["P002", "P010"] },
      { header: "Doanh số", ascending: ["P010", "P002"], descending: ["P002", "P010"] },
    ];
    for (const testCase of cases) {
      fireEvent.click(screen.getByRole("button", { name: testCase.header }));
      expect(voucherOrder()).toEqual(testCase.ascending);
      fireEvent.click(screen.getByRole("button", { name: testCase.header }));
      expect(voucherOrder()).toEqual(testCase.descending);
    }
  });

  it("table and detail form agree on both net revenues without subtracting VAT", () => {
    mockSession("manager");
    const data = vi.mocked(useFilteredRecords).mock.results.at(-1)?.value;
    const r = { ...record, gross: 100_000_000, discount: 5_000_000, accessories: 3_000_000, vat: 8_000_000, kts_commission: 2_000_000, project_cost: 4_000_000, nature: "cong_ty" };
    vi.mocked(useFilteredRecords).mockReturnValue({ ...data, filtered: [r], listFiltered: [r], listAllInPeriod: [r] });
    renderPage();
    const row = screen.getByRole("button", { name: "Xem phiếu P001" }).closest("tr");
    if (!row) throw new Error("Voucher row missing");
    expect(within(row).getAllByText("43.000.000 đ")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Xem phiếu P001" }));
    expect(within(screen.getByRole("dialog")).getAllByText("43.000.000 đ")).toHaveLength(2);
  });
});
