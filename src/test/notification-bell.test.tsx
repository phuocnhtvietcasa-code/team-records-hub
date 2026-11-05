import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationBell } from "@/components/NotificationBell";
import { useKpiTargets, useMe, useRecords, type Employee, type SalesRecord } from "@/lib/data";
import { useFilteredRecords } from "@/lib/use-filtered";

vi.mock("@/lib/data", () => ({ useKpiTargets: vi.fn(), useMe: vi.fn(), useRecords: vi.fn() }));
vi.mock("@/lib/use-filtered", () => ({ useFilteredRecords: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const employee: Employee = {
  id: "e1",
  code: "00001",
  created_at: "",
  department: "",
  full_name: "Nhân viên A",
  monthly_target: 1_000_000_000,
  position: "",
  team: "T1",
  team_role: "member",
  user_id: "u1",
};

function record(id: string, voucher: string, due: string, gross: number): SalesRecord {
  return {
    id,
    voucher_no: voucher,
    employee_id: "e1",
    customer: "Khách A",
    project: "",
    record_date: "2026-10-10",
    due_date: due,
    created_at: "",
    created_by: null,
    gross,
    deposit: 0,
    payment_amount: 0,
    discount: 0,
    accessories: 0,
    vat: 0,
    kts_commission: 0,
    project_cost: 0,
    nature: "ca_nhan",
    debt_status: "thanh_toan_1_phan",
  };
}

// today = 31/10/2026 → QC-001 quá hạn, SM-002 còn 3 ngày (sắp đến hạn).
const overdue = record("r1", "QC-001", "2026-10-20", 50_000_000);
const soon = record("r2", "SM-002", "2026-11-03", 50_000_000);
const employee2: Employee = { ...employee, id: "e2", code: "00002", full_name: "Nhân viên B", user_id: "u2" };
const other = { ...record("r3", "XX-003", "2026-10-21", 10_000_000), employee_id: "e2" };

function mockBell(role = "admin", day = 31) {
  vi.mocked(useMe).mockReturnValue({ role, me: { employee: employee } } as never);
  vi.mocked(useRecords).mockReturnValue({ data: [overdue, soon, other], isLoading: false } as never);
  vi.mocked(useKpiTargets).mockReturnValue({ data: [] } as never);
  vi.mocked(useFilteredRecords).mockReturnValue({
    filtered: [overdue, soon],
    scope: [employee],
    availableEmployees: [employee],
    listEmployees: [employee],
    listScope: [employee],
    listFiltered: [overdue, soon],
    employees: [employee, employee2],
    empMap: new Map([["e1", employee]]),
    today: new Date(2026, 9, day),
    loading: false,
  } as never);
}

function badge(): HTMLElement {
  return screen.getByRole("button", { name: /Thông báo/ });
}

describe("Thông báo: phạm vi, sắp xếp và lịch sinh", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("Admin thấy thông báo của toàn hệ thống", () => {
    mockBell("admin", 20);
    render(<NotificationBell />);
    fireEvent.click(badge());
    expect(screen.getByText("Phiếu XX-003 sắp đến hạn")).toBeInTheDocument();
  });

  it.each(["manager", "staff"])("%s chỉ thấy thông báo của chính mình", (role) => {
    mockBell(role, 20);
    render(<NotificationBell />);
    fireEvent.click(badge());
    expect(screen.queryByText(/XX-003/)).toBeNull();
    expect(screen.getByText("Phiếu QC-001 sắp đến hạn")).toBeInTheDocument();
  });

  it("KPI chỉ sinh vào ngày 1, 15, 22", () => {
    for (const [day, has] of [[1, true], [15, true], [22, true], [20, false], [31, false]] as const) {
      mockBell("staff", day);
      render(<NotificationBell />);
      fireEvent.click(badge());
      expect(screen.queryAllByText("Nhân viên A chưa đạt KPI tháng").length > 0).toBe(has);
      cleanup();
    }
  });

  it("đã đọc vẫn giữ nguyên vị trí trong danh sách", () => {
    mockBell("staff", 22);
    render(<NotificationBell />);
    fireEvent.click(badge());
    const before = screen.getAllByRole("listitem").map((li) => li.textContent);
    fireEvent.click(screen.getAllByRole("listitem")[0]!);
    fireEvent.click(badge());
    if (!screen.queryByRole("listitem")) fireEvent.click(badge());
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(before);
  });
});
