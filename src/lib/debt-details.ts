import {
  depositAppliedForRecord,
  formatVND,
  remainingDebt,
  remainingDebtAfterDeposit,
  type CustomerDeposit,
  type DepositAllocation,
} from "./finance";
import type { SalesRecord } from "./data";

export interface DepositWalletSummary {
  normalized_key: string;
  customer_name: string;
  project_name: string;
  staff_name: string;
  staff_id: string | null;
  total_deposited: number;
  total_refunded: number;
  total_allocated: number;
  available_balance: number;
  deposit_count: number;
  linked_record_codes: string[];
  pending_record_codes: string[];
  pending_remaining_debt: number;
  status_note: string | null;
}

export function debtDetailRemaining(record: SalesRecord, allocations: readonly DepositAllocation[] = []): number {
  const applied = depositAppliedForRecord(record.id, allocations);
  return remainingDebtAfterDeposit(record, applied);
}

export function depositWalletSummaries(
  deposits: readonly CustomerDeposit[],
  allocations: readonly DepositAllocation[],
  records: readonly SalesRecord[],
  allRecords: readonly SalesRecord[] = records,
  employeeIds?: readonly string[],
): DepositWalletSummary[] {
  const recordsById = new Map(allRecords.map((record) => [record.id, record]));
  const grouped = new Map<string, CustomerDeposit[]>();
  for (const deposit of deposits) {
    if (!deposit.customer_name.trim()) continue;
    const group = grouped.get(deposit.normalized_key) ?? [];
    group.push(deposit);
    grouped.set(deposit.normalized_key, group);
  }

  return [...grouped.entries()].flatMap(([normalized_key, walletDeposits]) => {
    const depositIds = new Set(walletDeposits.map((deposit) => deposit.id));
    const walletAllocations = allocations.filter((allocation) => depositIds.has(allocation.deposit_id));
    if (employeeIds && !walletDeposits.some((deposit) => deposit.staff_id && employeeIds.includes(deposit.staff_id))
      && !walletAllocations.some((allocation) => {
        const record = recordsById.get(allocation.sales_record_id);
        return record ? employeeIds.includes(record.employee_id) : false;
      })) return [];
    const linked = new Map<string, SalesRecord>();
    for (const allocation of walletAllocations) {
      const record = recordsById.get(allocation.sales_record_id);
      if (record) linked.set(record.id, record);
    }
    const pending = [...linked.values()].filter((record) => remainingDebtAfterDeposit(record, depositAppliedForRecord(record.id, allocations)) > 0);
    const total_deposited = walletDeposits.reduce((sum, deposit) => sum + (Number(deposit.amount) || 0), 0);
    const total_refunded = walletDeposits.reduce((sum, deposit) => sum + (Number(deposit.refunded_amount) || 0), 0);
    const total_allocated = walletAllocations.reduce((sum, allocation) => sum + (Number(allocation.applied_amount) || 0), 0);
    const available_balance = Math.max(0, total_deposited - total_refunded - total_allocated);
    if (available_balance === 0 && pending.length === 0) return [];

    const sample = walletDeposits[0]!;
    const pending_remaining_debt = pending.reduce((sum, record) => sum + remainingDebtAfterDeposit(record, depositAppliedForRecord(record.id, allocations)), 0);
    const pending_record_codes = pending.map((record) => record.voucher_no);
    return [{
      normalized_key,
      customer_name: sample.customer_name,
      project_name: sample.project_name,
      staff_name: [...new Set(walletDeposits.map((deposit) => deposit.staff_name?.trim()).filter(Boolean))].join(", "),
      staff_id: walletDeposits.find((deposit) => deposit.staff_id)?.staff_id ?? null,
      total_deposited,
      total_refunded,
      total_allocated,
      available_balance,
      deposit_count: walletDeposits.length,
      linked_record_codes: [...linked.values()].map((record) => record.voucher_no),
      pending_record_codes,
      pending_remaining_debt,
      status_note: available_balance === 0 && pending.length > 0
        ? `Đã khóa cấn trừ vào ${pending_record_codes.join(", ")} – chờ thu nốt ${formatVND(pending_remaining_debt)}`
        : null,
    }];
  });
}

export function debtDetailLists(
  records: SalesRecord[],
  deposits: readonly CustomerDeposit[] = [],
  allocations: readonly DepositAllocation[] = [],
  allRecords: readonly SalesRecord[] = records,
  employeeIds?: readonly string[],
) {
  return {
    deposit: records.filter((r) => r.deposit > 0 && remainingDebt(r) > 0),
    depositWallets: depositWalletSummaries(deposits, allocations, records, allRecords, employeeIds),
    unpaid: records.filter((r) => debtDetailRemaining(r, allocations) > 0),
    overpaid: records.filter((r) => debtDetailRemaining(r, allocations) < 0),
    paid: records.filter((r) => debtDetailRemaining(r, allocations) === 0 || (Number(r.payment_amount) + depositAppliedForRecord(r.id, allocations) > 0 && debtDetailRemaining(r, allocations) > 0)),
  };
}
