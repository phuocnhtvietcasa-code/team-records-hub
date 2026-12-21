import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { RecordForm, emptyRecord } from "./RecordForm";

afterEach(cleanup);

function renderForm(ui: React.ReactNode, deposits: unknown[] = [], allocations: unknown[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["customer-deposits"], deposits);
  client.setQueryData(["deposit-allocations"], allocations);
  client.setQueryData(["records"], []);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

it("keeps legacy deposit tracking separate from customer payment", async () => {
  const onSubmit = vi.fn().mockResolvedValue(false);
  renderForm(<RecordForm initial={{ ...emptyRecord("e1"), voucher_no: "P001", customer: "Khách A" }} employees={[]} submitLabel="Lưu" onSubmit={onSubmit} />);
  fireEvent.change(screen.getByLabelText("Doanh số tổng"), { target: { value: "100000000" } });
  fireEvent.change(screen.getByLabelText("Tiền cọc theo dõi"), { target: { value: "30000000" } });
  fireEvent.change(screen.getByLabelText("Tiền khách thanh toán thực tế"), { target: { value: "10000000" } });
  expect(screen.getByText("Công nợ").parentElement).toHaveTextContent("100.000.000 đ");
  expect(screen.getByText("Công nợ còn lại").parentElement).toHaveTextContent("90.000.000 đ");
  fireEvent.submit(screen.getByRole("button", { name: "Lưu" }).closest("form") as HTMLFormElement);
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ deposit: 30_000_000, payment_amount: 10_000_000, debt_status: "thanh_toan_1_phan" }), undefined));
});

it("shows allocated debt independent of a stale paid status", () => {
  renderForm(<RecordForm initial={{ ...emptyRecord("e1"), gross: 100_000_000, deposit: 30_000_000, payment_amount: 10_000_000, debt_status: "thanh_toan_du" }} employees={[]} submitLabel="Lưu" onSubmit={async () => false} />);
  expect(screen.getByText("Công nợ còn lại").parentElement).toHaveTextContent("90.000.000 đ");
  fireEvent.change(screen.getByLabelText("Tiền khách thanh toán thực tế"), { target: { value: "5000000" } });
  expect(screen.getByText("Công nợ còn lại").parentElement).toHaveTextContent("95.000.000 đ");
});

it("submits status derived from a negative signed balance", async () => {
  const onSubmit = vi.fn().mockResolvedValue(false);
  const { container } = renderForm(<RecordForm initial={{ ...emptyRecord("e1"), gross: 100, payment_amount: 110 }} employees={[]} submitLabel="Save" onSubmit={onSubmit} />);
  fireEvent.submit(container.querySelector("form") as HTMLFormElement);
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ debt_status: "thua_tien" }), undefined));
});

it("does not create a negative balance from a thua-tien label alone", async () => {
  const onSubmit = vi.fn().mockResolvedValue(false);
  const { container } = renderForm(<RecordForm initial={{ ...emptyRecord("e1"), gross: 100, debt_status: "thua_tien" }} employees={[]} submitLabel="Save" onSubmit={onSubmit} />);
  fireEvent.submit(container.querySelector("form") as HTMLFormElement);
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ debt_status: "chua_thanh_toan" }), undefined));
});

it("previews ledger allocation separately and collects only the remaining cash", async () => {
  const onSubmit = vi.fn().mockResolvedValue(false);
  const deposit = { id: "d1", customer_name: "Khách A", project_name: "Công trình A", normalized_key: "khách a||công trình a", staff_id: null, staff_name: "", amount: 70, refunded_amount: 0, deposit_date: "2026-12-01", note: "", created_at: "", updated_at: "" };
  renderForm(<RecordForm initial={{ ...emptyRecord("e1"), customer: "Khách A", project: "Công trình A", gross: 100, payment_amount: 10 }} employees={[]} isAdmin submitLabel="Lưu" onSubmit={onSubmit} />, [deposit]);
  expect(screen.getByText(/Cọc khả dụng của công trình: 70 đ/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Áp dụng trừ cọc khi lưu" }));
  expect(screen.getByText("Đã trừ cọc").parentElement).toHaveTextContent("70 đ");
  fireEvent.click(screen.getByRole("button", { name: "Thu đủ phần còn lại" }));
  expect(screen.getByLabelText("Tiền khách thanh toán thực tế")).toHaveValue("30");
  expect(screen.getByText("Công nợ còn lại").parentElement).toHaveTextContent("0 đ");
  fireEvent.submit(screen.getByRole("button", { name: "Lưu" }).closest("form") as HTMLFormElement);
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ payment_amount: 30, debt_status: "thanh_toan_du" }), [{ deposit_id: "d1", applied_amount: 70 }]));
});

it("keeps an explicitly cleared create-mode allocation empty on submit", async () => {
  const onSubmit = vi.fn().mockResolvedValue(false);
  const deposit = { id: "d1", customer_name: "Khách A", project_name: "Công trình A", normalized_key: "khách a||công trình a", staff_id: null, staff_name: "", amount: 70, refunded_amount: 0, deposit_date: "2026-12-01", note: "", created_at: "", updated_at: "" };
  renderForm(<RecordForm initial={{ ...emptyRecord("e1"), customer: "Khách A", project: "Công trình A", gross: 100 }} employees={[]} isAdmin submitLabel="Lưu" onSubmit={onSubmit} />, [deposit]);
  fireEvent.click(screen.getByRole("button", { name: "Áp dụng trừ cọc khi lưu" }));
  fireEvent.click(screen.getByRole("button", { name: "Hủy trừ cọc" }));
  expect(screen.getByText("Đã trừ cọc").parentElement).toHaveTextContent("0 đ");
  fireEvent.submit(screen.getByRole("button", { name: "Lưu" }).closest("form") as HTMLFormElement);
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ debt_status: "chua_thanh_toan" }), []));
});

it("disables customer and project inputs while a persisted allocation exists", () => {
  renderForm(<RecordForm initial={{ ...emptyRecord("e1"), id: "r1", customer: "Khách A", project: "Công trình A", gross: 100 }} employees={[]} isAdmin submitLabel="Lưu" onSubmit={async () => false} />, [], [{ id: "a1", deposit_id: "d1", sales_record_id: "r1", applied_amount: 30 }]);
  expect(screen.getByDisplayValue("Khách A")).toBeDisabled();
  expect(screen.getByDisplayValue("Công trình A")).toBeDisabled();
  expect(screen.getByText("Hủy trừ cọc trước khi đổi khách hàng hoặc công trình.")).toBeInTheDocument();
});
