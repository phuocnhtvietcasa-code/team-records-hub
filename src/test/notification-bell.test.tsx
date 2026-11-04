import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationBell } from "@/components/NotificationBell";
import { useKpiTargets, type Employee, type SalesRecord } from "@/lib/data";
import { useFilteredRecords } from "@/lib/use-filtered";

vi.mock("@/lib/data", () => ({ useKpiTargets: vi.fn() }));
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

function mockBell() {
  vi.mocked(useKpiTargets).mockReturnValue({ data: [] } as never);
  vi.mocked(useFilteredRecords).mockReturnValue({
    filtered: [overdue, soon],
    scope: [employee],
    availableEmployees: [employee],
    listEmployees: [employee],
    listScope: [employee],
    listFiltered: [overdue, soon],
    employees: [employee],
    empMap: new Map([["e1", employee]]),
    today: new Date(2026, 9, 31),
    loading: false,
  } as never);
}

function badge(): HTMLElement {
  return screen.getByRole("button", { name: /Thông báo/ });
}

describe("Chuông thông báo: badge chưa đọc, sắp xếp và đánh dấu đã đọc", () => {
  beforeEach(() => {
    localStorage.clear();
    mockBell();
  });
  afterEach(cleanup);

  it("huy hiệu đỏ trên chuông đếm đúng số thông báo chưa đọc", () => {
    render(<NotificationBell />);
    const bell = badge();
    expect(bell).toHaveAccessibleName("Thông báo (3 mới)");
    expect(bell).toHaveTextContent("3");
  });

  it("đưa thông báo chưa đọc lên đầu; bấm vào phiếu thì badge giảm, hết đậm và tụt xuống cuối", () => {
    // KPI đã được bấm xem từ trước → phải nằm dưới các phiếu chưa đọc.
    localStorage.setItem("vietcasa-notif-seen", JSON.stringify(["kpi-e1-2026-9"]));
    render(<NotificationBell />);
    expect(badge()).toHaveAccessibleName("Thông báo (2 mới)");
    fireEvent.click(badge());

    const items = screen.getAllByRole("listitem");
    const title = screen.getByText("Phiếu QC-001 đã quá hạn");
    const item = title.closest("li")!;
    expect(items[0]).toBe(item); // chưa đọc lên đầu
    expect(items.at(-1)).toBe(screen.getByText("Nhân viên A chưa đạt KPI tháng").closest("li")); // đã đọc xuống cuối
    expect(title).toHaveClass("font-bold");
    expect(item).toHaveClass("bg-muted/50");

    fireEvent.click(item);

    // Modal chi tiết phiếu vẫn mở đúng phiếu vừa bấm.
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Chi tiết phiếu QC-001");
    fireEvent.keyDown(dialog, { key: "Escape" });

    // Badge tự giảm còn 1.
    expect(badge()).toHaveAccessibleName("Thông báo (1 mới)");
    expect(badge()).toHaveTextContent("1");

    // Mở lại danh sách: QC-001 đã đọc nên xuống cuối và không còn đậm.
    fireEvent.click(badge());
    const after = screen.getAllByRole("listitem");
    expect(after.at(-1)).toBe(screen.getByText("Phiếu QC-001 đã quá hạn").closest("li"));
    expect(screen.getByText("Phiếu QC-001 đã quá hạn")).not.toHaveClass("font-bold");
    expect(screen.getByText("Phiếu QC-001 đã quá hạn").closest("li")).not.toHaveClass("bg-muted/50");
    expect(screen.getByText("Phiếu SM-002 sắp đến hạn")).toHaveClass("font-bold");
  });

  it("bấm hết thông báo thì badge biến mất", () => {
    render(<NotificationBell />);
    fireEvent.click(badge());
    // KPI không có phiếu: bấm vẫn đánh dấu đã đọc, danh sách vẫn mở.
    fireEvent.click(screen.getByText("Nhân viên A chưa đạt KPI tháng").closest("li")!);
    expect(badge()).toHaveAccessibleName("Thông báo (2 mới)");
    // Bấm phiếu quá hạn (danh sách còn mở) → mở modal chi tiết; đóng modal rồi bấm phiếu còn lại.
    fireEvent.click(screen.getByText("Phiếu QC-001 đã quá hạn").closest("li")!);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(badge());
    fireEvent.click(screen.getByText("Phiếu SM-002 sắp đến hạn").closest("li")!);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(badge()).toHaveAccessibleName("Thông báo");
    expect(badge()).not.toHaveTextContent("0");
  });

  it("thông báo đã đọc được lưu lại và không hiện lại khi tải trang", () => {
    render(<NotificationBell />);
    fireEvent.click(badge());
    fireEvent.click(screen.getByText("Phiếu QC-001 đã quá hạn").closest("li")!);
    cleanup();

    mockBell();
    render(<NotificationBell />);
    expect(badge()).toHaveAccessibleName("Thông báo (2 mới)");
    fireEvent.click(badge());
    expect(screen.getByText("Phiếu QC-001 đã quá hạn")).not.toHaveClass("font-bold");
  });
});
