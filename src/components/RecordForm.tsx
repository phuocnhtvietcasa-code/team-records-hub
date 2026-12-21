import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/MoneyInput";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DEBT_STATUS_LABELS,
  NATURE_LABELS,
  debtAmount,
  allocateDepositForRecord,
  depositAppliedForRecord,
  normalizeDepositKey,
  formatVND,
  companyRevenue,
  normalizeDebtStatusAfterDeposit,
  netRevenue,
  remainingDebtAfterDeposit,
  toISODate,
} from "@/lib/finance";
import { customerDepositsQuery, depositAllocationsQuery, recordsQuery, replaceDepositAllocations, type Employee, type SalesRecord, type SalesRecordInsert } from "@/lib/data";
import type { PlannedDepositAllocation } from "@/lib/finance";
import { depositErrorMessage } from "@/lib/deposit-errors";

export type FormValues = Omit<SalesRecordInsert, "id" | "created_at" | "created_by">;

export function emptyRecord(employeeId: string): FormValues {
  const today = new Date();
  const due = new Date(today.getTime() + 30 * 86_400_000);
  return {
    record_date: toISODate(today),
    voucher_no: "",
    employee_id: employeeId,
    customer: "",
    project: "",
    gross: 0,
    discount: 0,
    accessories: 0,
    vat: 0,
    kts_commission: 0,
    project_cost: 0,
    nature: "ca_nhan",
    deposit: 0,
    payment_amount: 0,
    due_date: toISODate(due),
    debt_status: "chua_thanh_toan",
  };
}

const MONEY: [keyof FormValues, string][] = [
  ["gross", "Doanh số tổng"],
  ["discount", "Chiết khấu bán hàng"],
  ["accessories", "Tiền phụ kiện / Dịch vụ"],
  ["vat", "Thuế GTGT"],
  ["kts_commission", "Hoa hồng KTS"],
  ["project_cost", "Chi phí công trình"],
];

export function RecordForm({
  initial,
  employees,
  lockEmployee,
  submitLabel,
  onSubmit,
  onDelete,
  readOnly = false,
  isAdmin = false,
}: {
  initial: FormValues | SalesRecord;
  employees: Employee[];
  lockEmployee?: boolean;
  submitLabel: string;
  onSubmit: (v: FormValues, allocationPlan?: PlannedDepositAllocation[]) => Promise<boolean>;
  onDelete?: () => void;
  readOnly?: boolean;
  isAdmin?: boolean;
}) {
  const [v, setV] = useState<FormValues>(() => {
    const { id: _i, created_at: _c, created_by: _b, ...rest } = initial as SalesRecord;
    return rest as FormValues;
  });
  const [busy, setBusy] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<PlannedDepositAllocation[] | null>(null);
  const pendingPlanRef = useRef<PlannedDepositAllocation[] | null>(null);
  const [allocationOverride, setAllocationOverride] = useState<number | null>(null);
  const qc = useQueryClient();
  const { data: deposits = [] } = useQuery(customerDepositsQuery);
  const { data: allocations = [] } = useQuery(depositAllocationsQuery);
  const { data: records = [] } = useQuery(recordsQuery);
  const recordId = (initial as SalesRecord).id;
  const set = <K extends keyof FormValues>(k: K, val: FormValues[K]) => {
    if (["customer", "project", "gross", "discount", "vat"].includes(k)) { pendingPlanRef.current = null; setPendingPlan(null); }
    setV((p) => ({ ...p, [k]: val }));
  };
  const n = (k: keyof FormValues) => Number(v[k] ?? 0);
  const amounts = {
    gross: n("gross"), discount: n("discount"), accessories: n("accessories"), vat: n("vat"),
    kts_commission: n("kts_commission"), project_cost: n("project_cost"), nature: v.nature ?? "ca_nhan",
      deposit: n("deposit"), payment_amount: n("payment_amount"), debt_status: v.debt_status ?? "chua_thanh_toan",
  };

  const existingApplied = recordId ? depositAppliedForRecord(recordId, allocations) : 0;
  const formRecord = { ...amounts, id: recordId ?? "pending", customer: v.customer ?? "", project: v.project ?? "", debt_status: "dang_tru_coc" };
  const previewPlan = pendingPlan;
  const applied = previewPlan ? previewPlan.reduce((sum, row) => sum + row.applied_amount, 0) : allocationOverride ?? existingApplied;
  const walletKey = normalizeDepositKey(v.customer ?? "", v.project ?? "");
  const matchingDeposits = useMemo(() => deposits.filter((deposit) => deposit.normalized_key === walletKey), [deposits, walletKey]);
  const available = matchingDeposits.reduce((sum, deposit) => sum + Math.max(0, Number(deposit.amount) - Number(deposit.refunded_amount) - allocations.filter((allocation) => allocation.deposit_id === deposit.id && allocation.sales_record_id !== recordId).reduce((total, allocation) => total + Number(allocation.applied_amount), 0)), 0);
  const lockedCodes = matchingDeposits.flatMap((deposit) => allocations.filter((allocation) => allocation.deposit_id === deposit.id && allocation.sales_record_id !== recordId).map((allocation) => records.find((record) => record.id === allocation.sales_record_id)).filter((record) => record && remainingDebtAfterDeposit(record, depositAppliedForRecord(record.id, allocations)) > 0).map((record) => record!.voucher_no));
  const remaining = remainingDebtAfterDeposit(amounts, applied);
  const doApply = async () => {
    const plan = allocateDepositForRecord(formRecord, deposits, allocations);
    if (!recordId) { pendingPlanRef.current = plan; setPendingPlan(plan); return; }
    setBusy(true);
    try {
      await replaceDepositAllocations(recordId, plan);
      setPendingPlan(null); setAllocationOverride(plan.reduce((sum, row) => sum + row.applied_amount, 0));
      await qc.invalidateQueries({ queryKey: ["deposit-allocations"] });
      await qc.invalidateQueries({ queryKey: ["customer-deposits"] });
      toast.info("Đã cập nhật trừ cọc. Hãy lưu phiếu để cập nhật trạng thái công nợ.");
    } catch (error) { toast.error(depositErrorMessage(error)); }
    finally { setBusy(false); }
  };
  const doClear = async () => {
    if (!recordId) { pendingPlanRef.current = []; setPendingPlan([]); setAllocationOverride(0); return; }
    setBusy(true);
    try {
      await replaceDepositAllocations(recordId, []);
      setPendingPlan(null); setAllocationOverride(0);
      await qc.invalidateQueries({ queryKey: ["deposit-allocations"] });
      await qc.invalidateQueries({ queryKey: ["customer-deposits"] });
      toast.info("Đã hủy trừ cọc. Hãy lưu phiếu để cập nhật trạng thái công nợ.");
    } catch (error) { toast.error(depositErrorMessage(error)); }
    finally { setBusy(false); }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const submittedPlan = pendingPlanRef.current === null ? undefined : pendingPlanRef.current;
        const submittedApplied = submittedPlan?.reduce((sum, row) => sum + row.applied_amount, 0) ?? allocationOverride ?? existingApplied;
        const ok = await onSubmit({ ...v, debt_status: normalizeDebtStatusAfterDeposit(amounts, submittedApplied) }, submittedPlan);
        setBusy(false);
        if (ok && !onDelete) { pendingPlanRef.current = null; setPendingPlan(null); setAllocationOverride(null); setV(emptyRecord(v.employee_id)); }
      }}
    >
      <fieldset disabled={readOnly} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label="Ngày ghi nhận">
          <Input type="date" required value={v.record_date ?? ""} onChange={(e) => set("record_date", e.target.value)} />
        </Field>
        <Field label="Số phiếu">
          <Input required pattern="[A-Za-z0-9\-_/]+" value={v.voucher_no} onChange={(e) => set("voucher_no", e.target.value)} />
        </Field>
        <Field label="Nhân viên">
          <Select value={v.employee_id} onValueChange={(x) => set("employee_id", x)} disabled={!!lockEmployee}>
            <SelectTrigger><SelectValue placeholder="Chọn nhân viên" /></SelectTrigger>
            <SelectContent>
              {employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Tính chất">
          <Select value={v.nature ?? "ca_nhan"} onValueChange={(x) => set("nature", x)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(NATURE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Tên khách hàng">
          <Input required disabled={existingApplied > 0} value={v.customer} onChange={(e) => set("customer", e.target.value)} />
        </Field>
        <Field label="Công trình">
          <Input disabled={existingApplied > 0} value={v.project} onChange={(e) => set("project", e.target.value)} />
        </Field>
        {MONEY.map(([k, label]) => (
          <Field key={k} label={label}>
            <MoneyInput aria-label={label} value={Number(v[k] ?? 0)} onValueChange={(amount) => set(k, amount as never)} />
          </Field>
        ))}
        <Field label="Tiền cọc theo dõi">
          <MoneyInput aria-label="Tiền cọc theo dõi" value={Number(v.deposit ?? 0)} onValueChange={(amount) => set("deposit", amount)} />
        </Field>
        <Field label="Tiền khách thanh toán thực tế">
          <MoneyInput aria-label="Tiền khách thanh toán thực tế" value={Number(v.payment_amount ?? 0)} onValueChange={(amount) => set("payment_amount", amount)} />
        </Field>
        <Field label="Hạn thanh toán">
          <Input type="date" required value={v.due_date ?? ""} onChange={(e) => set("due_date", e.target.value)} />
        </Field>
        <Field label="Trạng thái công nợ" className="sm:col-span-2">
          <Select value={readOnly ? v.debt_status ?? "chua_thanh_toan" : normalizeDebtStatusAfterDeposit(amounts, applied)} onValueChange={(x) => set("debt_status", x)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(DEBT_STATUS_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      </fieldset>
      {!readOnly && existingApplied > 0 && <p className="text-xs text-muted-foreground">Hủy trừ cọc trước khi đổi khách hàng hoặc công trình.</p>}

      {matchingDeposits.length > 0 && <div className="rounded-md border bg-card p-3 text-sm">
        <p className="font-medium">Cọc khả dụng của công trình: {formatVND(available)}{applied > 0 ? ` · Đang áp dụng: ${formatVND(applied)}` : ""}</p>
        {lockedCodes.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Cọc đang khóa chờ thu nốt tại phiếu: {[...new Set(lockedCodes)].join(", ")}</p>}
      </div>}
      {!readOnly && isAdmin && <div className="flex flex-wrap gap-2">
        {applied > 0 ? <><span className="self-center text-sm text-muted-foreground">Đang trừ cọc: {formatVND(applied)}</span><Button type="button" variant="outline" disabled={busy} onClick={doClear}>Hủy trừ cọc</Button></>
          : <Button type="button" variant="outline" disabled={busy || available <= 0 || !(v.customer ?? "").trim()} onClick={doApply}>{recordId ? "Áp dụng trừ cọc" : "Áp dụng trừ cọc khi lưu"}</Button>}
        <Button type="button" variant="outline" disabled={busy} onClick={() => set("payment_amount", Math.max(0, debtAmount(amounts) - applied))}>Thu đủ phần còn lại</Button>
      </div>}

      <div className="grid min-w-0 gap-3 rounded-lg bg-secondary p-3 text-sm sm:grid-cols-2">
        <Calc label="DT thuần nhân viên" value={formatVND(netRevenue(amounts))} />
        <Calc label="DT thuần công ty" value={formatVND(companyRevenue(amounts))} />
        <Calc label="Công nợ" value={formatVND(debtAmount(amounts))} />
        <Calc label="Đã trừ cọc" value={formatVND(applied)} />
        <Calc label="Đã thanh toán thực tế" value={formatVND(n("payment_amount"))} />
        <Calc label="Công nợ còn lại" value={formatVND(remaining)} />
        {remaining === 0 && applied > 0 && <p className="sm:col-span-2 text-xs text-muted-foreground">Đã trừ cọc {formatVND(applied)} · Trạng thái: Thanh toán đủ</p>}
      </div>

      {!readOnly && <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy || !v.employee_id}>{busy ? "Đang lưu..." : submitLabel}</Button>
        {onDelete && <Button type="button" variant="destructive" onClick={onDelete}>Xóa</Button>}
      </div>}
    </form>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 space-y-1 ${className ?? ""}`}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
function Calc({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="break-words font-semibold text-secondary-foreground">{value}</p>
    </div>
  );
}
