import { positiveRemainingDebtRecords, remainingDebt } from "./finance";
import type { SalesRecord } from "./data";

export function debtDetailLists(records: SalesRecord[]) {
  return {
    deposit: records.filter((r) => r.deposit > 0 && remainingDebt(r) > 0),
    unpaid: positiveRemainingDebtRecords(records),
    overpaid: records.filter((r) => remainingDebt(r) < 0),
    paid: records.filter((r) => remainingDebt(r) === 0 || (r.payment_amount > 0 && remainingDebt(r) > 0)),
  };
}
