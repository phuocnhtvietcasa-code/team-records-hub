import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NotificationBell } from "@/components/NotificationBell";
import { useEmployees, useMe, useRecords } from "@/lib/data";

const upsert = vi.fn(async (row: { notification_id: string; read_at: string }) => {
  reads.push({ notification_id: row.notification_id, read_at: "2099-01-01T00:00:00Z" });
  return { error: null };
});
const rows = [
  { id: "n2", kind: "overdue", title: "Phiếu B quá hạn", detail: "", created_at: "2026-11-05T00:00:00Z", record_id: null },
  { id: "n1", kind: "soon", title: "Phiếu A sắp đến hạn", detail: "", created_at: "2026-11-04T00:00:00Z", record_id: null },
];
const reads = [{ notification_id: "n1", read_at: "2026-11-04T05:00:00Z" }];

vi.mock("@/lib/data", () => ({ useEmployees: vi.fn(), useMe: vi.fn(), useRecords: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (t: string) =>
      t === "notifications"
        ? { select: () => ({ order: () => ({ limit: async () => ({ data: rows, error: null }) }) }) }
        : { select: () => ({ eq: async () => ({ data: reads, error: null }) }), upsert },
  },
}));

function setup() {
  vi.mocked(useMe).mockReturnValue({ role: "staff", me: { id: "u1" } } as never);
  vi.mocked(useEmployees).mockReturnValue({ data: [] } as never);
  vi.mocked(useRecords).mockReturnValue({ data: [] } as never);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NotificationBell />
    </QueryClientProvider>,
  );
}

describe("Chuông thông báo đọc từ máy chủ", () => {
  afterEach(cleanup);

  it("badge đếm số chưa đọc, danh sách mới nhất lên đầu", async () => {
    setup();
    await waitFor(() => expect(screen.getByRole("button", { name: "Thông báo (1 mới)" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Thông báo/ }));
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items[0]).toContain("Phiếu B quá hạn");
  });

  it("bấm thông báo lưu trạng thái đã đọc lên máy chủ và giảm badge", async () => {
    setup();
    await waitFor(() => screen.getByRole("button", { name: "Thông báo (1 mới)" }));
    fireEvent.click(screen.getByRole("button", { name: /Thông báo/ }));
    fireEvent.click(screen.getByText("Phiếu B quá hạn"));
    await waitFor(() => expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ notification_id: "n2", user_id: "u1" })));
    await waitFor(() => expect(screen.getByRole("button", { name: "Thông báo", hidden: true })).toBeInTheDocument());
  });
});
