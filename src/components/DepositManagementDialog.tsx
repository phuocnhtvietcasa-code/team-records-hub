import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/MoneyInput";
import { customerDepositsQuery, depositAllocationsQuery, recordsQuery, upsertCustomerDeposit, deleteCustomerDeposit, type CustomerDeposit } from "@/lib/data";
import { formatVND, toISODate } from "@/lib/finance";
import { depositErrorMessage } from "@/lib/deposit-errors";

const today = () => toISODate(new Date());

export function DepositManagementDialog({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CustomerDeposit | null>(null);
  const [customer, setCustomer] = useState("");
  const [project, setProject] = useState("");
  const [amount, setAmount] = useState(0);
  const [refunded, setRefunded] = useState(0);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const depositsQuery = useQuery({ ...customerDepositsQuery, enabled: open });
  const allocationsQuery = useQuery({ ...depositAllocationsQuery, enabled: open });
  const deposits = depositsQuery.data ?? [];
  const allocations = allocationsQuery.data ?? [];
  const { data: records = [] } = useQuery({ ...recordsQuery, enabled: open });
  const suggestions = useMemo(() => ({
    customers: [...new Set(records.map((record) => record.customer).filter(Boolean))],
    projects: [...new Set(records.map((record) => record.project).filter(Boolean))],
  }), [records]);
  const allocatedByDeposit = (id: string) => allocations.filter((allocation) => allocation.deposit_id === id).reduce((sum, allocation) => sum + (Number(allocation.applied_amount) || 0), 0);
  const visible = deposits.filter((deposit) => `${deposit.customer_name} ${deposit.project_name}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const editingAllocated = editing ? allocatedByDeposit(editing.id) : 0;
  const maxRefund = editing ? Math.max(0, amount - editingAllocated) : 0;
  const queryBlocked = depositsQuery.isPending || allocationsQuery.isPending || !!depositsQuery.error || !!allocationsQuery.error;

  function reset() {
    setEditing(null); setCustomer(""); setProject(""); setAmount(0); setRefunded(0); setDate(today()); setNote("");
  }
  function edit(deposit: CustomerDeposit) {
    setEditing(deposit); setCustomer(deposit.customer_name); setProject(deposit.project_name); setAmount(Number(deposit.amount));
    setRefunded(Number(deposit.refunded_amount)); setDate(deposit.deposit_date); setNote(deposit.note ?? "");
  }
  async function refresh() {
    await Promise.all([qc.invalidateQueries({ queryKey: ["customer-deposits"] }), qc.invalidateQueries({ queryKey: ["deposit-allocations"] })]);
  }
  async function save() {
    if (!isAdmin || queryBlocked) return;
    if (!customer.trim()) { toast.error("Vui lòng nhập tên khách hàng."); return; }
    if (!date.trim()) { toast.error("Vui lòng chọn ngày nhận tiền cọc."); return; }
    if (!editing && amount <= 0) { toast.error("Tổng tiền cọc phải lớn hơn 0."); return; }
    if (editing && amount < editingAllocated) { toast.error(`Tổng tiền cọc không được thấp hơn số đã trừ ${formatVND(editingAllocated)}.`); return; }
    if (refunded > maxRefund) { toast.error(`Số tiền hoàn không được vượt quá ${formatVND(maxRefund)}.`); return; }
    setBusy(true);
    try {
      await upsertCustomerDeposit({
        ...(editing ? { id: editing.id } : {}),
        customer_name: customer.trim(), project_name: project.trim(),
        amount, refunded_amount: refunded, deposit_date: date, note: note.trim(),
        staff_name: editing?.staff_name ?? "", staff_id: editing?.staff_id ?? null,
      });
      await refresh(); reset(); toast.success(editing ? "Đã cập nhật tiền cọc." : "Đã thêm tiền cọc.");
    } catch (error) { toast.error(depositErrorMessage(error)); }
    finally { setBusy(false); }
  }
  async function remove(deposit: CustomerDeposit) {
    if (!isAdmin || queryBlocked || allocatedByDeposit(deposit.id) > 0) return;
    if (!window.confirm(`Xóa khoản tiền cọc của ${deposit.customer_name}?`)) return;
    setBusy(true);
    try {
      await deleteCustomerDeposit(deposit.id); await refresh();
      if (editing?.id === deposit.id) reset();
      toast.success("Đã xóa tiền cọc.");
    } catch (error) { toast.error(depositErrorMessage(error)); }
    finally { setBusy(false); }
  }

  return <>
    <Button type="button" variant="outline" onClick={() => { reset(); setOpen(true); }}>Quản lý tiền cọc</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-auto">
        <DialogHeader><DialogTitle>Quản lý tiền cọc</DialogTitle><DialogDescription>{isAdmin ? "Thêm, cập nhật, hoàn hoặc xóa tiền cọc của khách hàng." : "Danh sách tiền cọc ở chế độ chỉ xem."}</DialogDescription></DialogHeader>
        <Input aria-label="Tìm tiền cọc" placeholder="Tìm khách hàng hoặc công trình…" value={search} onChange={(event) => setSearch(event.target.value)} />
        {(depositsQuery.isPending || allocationsQuery.isPending) && <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">Đang tải dữ liệu tiền cọc...</p>}
        {depositsQuery.error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Không tải được danh sách tiền cọc: {depositErrorMessage(depositsQuery.error)}</p>}
        {allocationsQuery.error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Không tải được dữ liệu phân bổ tiền cọc: {depositErrorMessage(allocationsQuery.error)}</p>}
        <div className="max-h-56 overflow-auto rounded-md border">
          {visible.map((deposit) => <div key={deposit.id} className="flex flex-wrap items-center justify-between gap-2 border-b p-3 text-sm last:border-0">
            <div><p className="font-medium">{deposit.customer_name} · {deposit.project_name || "Chưa có công trình"}</p><p className="text-xs text-muted-foreground">{formatVND(Number(deposit.amount) - Number(deposit.refunded_amount) - allocatedByDeposit(deposit.id))} khả dụng</p>{allocatedByDeposit(deposit.id) > 0 && <p className="mt-1 text-xs text-muted-foreground">Không thể xóa: khoản cọc đang được trừ.</p>}</div>
            {isAdmin && <div className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={() => edit(deposit)}>Sửa / hoàn</Button><Button type="button" size="sm" variant="destructive" disabled={busy || queryBlocked || allocatedByDeposit(deposit.id) > 0} onClick={() => remove(deposit)}>Xóa</Button></div>}
          </div>)}
          {visible.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">Không có khoản cọc phù hợp.</p>}
        </div>
        {isAdmin && <section className="space-y-3 rounded-md border p-3">
          <h3 className="text-sm font-semibold">{editing ? "Cập nhật tiền cọc" : "Thêm tiền cọc"}</h3>
          <datalist id="deposit-customers">{suggestions.customers.map((value) => <option key={value} value={value} />)}</datalist>
          <datalist id="deposit-projects">{suggestions.projects.map((value) => <option key={value} value={value} />)}</datalist>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="deposit-customer">Tên khách hàng *</Label><Input id="deposit-customer" list="deposit-customers" required disabled={editingAllocated > 0} value={customer} onChange={(event) => setCustomer(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="deposit-project">Công trình</Label><Input id="deposit-project" list="deposit-projects" disabled={editingAllocated > 0} value={project} onChange={(event) => setProject(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="deposit-amount">Tổng tiền cọc</Label><MoneyInput id="deposit-amount" aria-label="Tổng tiền cọc" value={amount} onValueChange={setAmount} /></div>
            <div className="space-y-1"><Label htmlFor="deposit-refund">Đã hoàn</Label><MoneyInput id="deposit-refund" aria-label="Đã hoàn" value={refunded} onValueChange={setRefunded} disabled={!editing} /></div>
            <div className="space-y-1"><Label htmlFor="deposit-date">Ngày nhận</Label><Input id="deposit-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="deposit-note">Ghi chú</Label><Input id="deposit-note" value={note} onChange={(event) => setNote(event.target.value)} /></div>
          </div>
          {editingAllocated > 0 && <p className="text-xs text-muted-foreground">Hủy trừ cọc trước khi đổi khách hàng hoặc công trình.</p>}
          {editing && <p className="text-xs text-muted-foreground">Tổng số tiền đã hoàn không được vượt quá {formatVND(maxRefund)} (đã trừ phần phân bổ).</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={reset}>Làm mới</Button><Button type="button" disabled={busy || queryBlocked} onClick={save}>{busy ? "Đang lưu…" : editing ? "Lưu thay đổi" : "Thêm tiền cọc"}</Button></div>
        </section>}
      </DialogContent>
    </Dialog>
  </>;
}
