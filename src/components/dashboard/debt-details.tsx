import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RecordForm } from "@/components/RecordForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { customerDepositsQuery, depositAllocationsQuery, type Employee, type SalesRecord } from "@/lib/data";
import { debtDetailLists, debtDetailRemaining } from "@/lib/debt-details";
import { depositAppliedForRecord, formatVND, grossPercentage } from "@/lib/finance";
import { depositErrorMessage } from "@/lib/deposit-errors";
import { RevenueSection } from "./revenue-ui";

const LISTS = [
  { key: "deposit", label: "Đang có tiền cọc", amount: "Số tiền cọc", percent: "Tỷ lệ cọc" },
  { key: "unpaid", label: "Chưa thanh toán", amount: "Công nợ còn lại", percent: "Tỷ lệ nợ" },
  { key: "overpaid", label: "Thừa tiền", amount: "Công nợ còn lại", percent: "Tỷ lệ nợ" },
  { key: "paid", label: "Đã thanh toán", amount: "Số tiền thanh toán", percent: null },
] as const;

export function DebtDetails({ records, employees, empMap, allRecords = records, employeeIds }: { records: SalesRecord[]; employees: Employee[]; empMap: Map<string, Employee>; allRecords?: SalesRecord[]; employeeIds?: string[] }) {
  const [detail, setDetail] = useState<SalesRecord | null>(null);
  const depositsQuery = useQuery(customerDepositsQuery);
  const allocationsQuery = useQuery(depositAllocationsQuery);
  const deposits = depositsQuery.data ?? [];
  const allocations = allocationsQuery.data ?? [];
  const groups = debtDetailLists(records, deposits, allocations, allRecords, employeeIds);
  const walletLoading = depositsQuery.isPending || allocationsQuery.isPending;
  const walletError = depositsQuery.error ?? allocationsQuery.error;
  return <>
    <RevenueSection title="Chi tiết phiếu công nợ">
      <Tabs defaultValue="deposit" className="min-w-0">
        <div className="max-w-full overflow-x-auto">
          <TabsList className="h-auto justify-start">
            {LISTS.map((list) => <TabsTrigger key={list.key} value={list.key}>{list.label} ({list.key === "deposit" ? groups.depositWallets.length : groups[list.key].length})</TabsTrigger>)}
          </TabsList>
        </div>
        {LISTS.map((list) => <TabsContent key={list.key} value={list.key}>
          {list.key === "deposit" ? walletLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Đang tải sổ tiền cọc…</p>
            : walletError ? <p role="alert" className="py-8 text-center text-sm text-destructive">Không thể tải sổ tiền cọc: {depositErrorMessage(walletError)}</p>
            : <Table className="min-w-[900px]">
            <TableHeader><TableRow>
              <TableHead>Tên khách hàng</TableHead><TableHead>Công trình</TableHead><TableHead>Nhân viên</TableHead>
              <TableHead className="text-right">Tổng tiền cọc</TableHead><TableHead className="text-right">Đã hoàn</TableHead>
              <TableHead className="text-right">Đã phân bổ</TableHead><TableHead className="text-right">Số dư khả dụng</TableHead>
              <TableHead>Phiếu liên kết / trạng thái</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {groups.depositWallets.map((wallet) => <TableRow key={wallet.normalized_key}>
                <TableCell>{wallet.customer_name}</TableCell><TableCell>{wallet.project_name}</TableCell><TableCell>{wallet.staff_name || (wallet.staff_id ? empMap.get(wallet.staff_id)?.full_name : null) || "—"}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{formatVND(wallet.total_deposited)}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{formatVND(wallet.total_refunded)}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{formatVND(wallet.total_allocated)}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{formatVND(wallet.available_balance)}</TableCell>
                <TableCell>{wallet.status_note ?? (wallet.linked_record_codes.length ? wallet.linked_record_codes.join(", ") : "Chưa liên kết phiếu")}</TableCell>
              </TableRow>)}
              {groups.depositWallets.length === 0 && <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">Không có tiền cọc đang hoạt động.</TableCell></TableRow>}
            </TableBody>
          </Table> : <>
          <Table className="min-w-[640px]">
            <TableHeader><TableRow>
              <TableHead>Số phiếu</TableHead><TableHead>Tên nhân viên</TableHead><TableHead>Tên khách hàng</TableHead>
              <TableHead className="text-right">{list.amount}</TableHead>
              {list.percent && <TableHead className="text-right">{list.percent}</TableHead>}
            </TableRow></TableHeader>
            <TableBody>
              {groups[list.key].map((r) => {
                const depositApplied = depositAppliedForRecord(r.id, allocations);
                const amount = list.key === "unpaid" || list.key === "overpaid"
                  ? debtDetailRemaining(r, allocations)
                  : Number(r.payment_amount) + depositApplied;
                return <TableRow key={r.id}>
                  <TableCell><Button type="button" variant="link" className="h-auto p-0" aria-label={`Xem phiếu ${r.voucher_no}`} onClick={() => setDetail(r)}>{r.voucher_no}</Button></TableCell>
                  <TableCell>{empMap.get(r.employee_id)?.full_name ?? "—"}</TableCell><TableCell>{r.customer}</TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">{formatVND(amount)}</TableCell>
                  {list.percent && <TableCell className="text-right tabular-nums">{grossPercentage(amount, r.gross).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%</TableCell>}
                </TableRow>;
              })}
              {groups[list.key].length === 0 && <TableRow><TableCell colSpan={list.percent ? 5 : 4} className="py-8 text-center text-muted-foreground">Không có phiếu.</TableCell></TableRow>}
            </TableBody>
            {list.key === "unpaid" && groups.unpaid.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={3} className="font-semibold">Tổng công nợ còn lại</TableCell>
                  <TableCell data-testid="debt-footer-total" className="text-right whitespace-nowrap tabular-nums font-semibold">{formatVND(groups.unpaid.reduce((a, r) => a + debtDetailRemaining(r, allocations), 0))}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            )}
          </Table>
          </>}
        </TabsContent>)}
      </Tabs>
    </RevenueSection>
    <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}>
      <DialogContent className="max-w-2xl overflow-auto">
        <DialogHeader><DialogTitle>Chi tiết phiếu {detail?.voucher_no}</DialogTitle><DialogDescription>Thông tin doanh số và công nợ của phiếu.</DialogDescription></DialogHeader>
        {detail && <RecordForm key={detail.id} initial={detail} employees={employees} readOnly submitLabel="" onSubmit={async () => false} />}
      </DialogContent>
    </Dialog>
  </>;
}
