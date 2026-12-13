import { useState } from "react";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import type { DateRange as PickerRange } from "react-day-picker";
import { CalendarRange, Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ExportFormat } from "@/lib/export-report";
import type { DateRange } from "@/lib/finance";
import { cn } from "@/lib/utils";

const iso = (d: Date) => format(d, "yyyy-MM-dd");

export function ExportReportButton({ onExport }: { onExport: (format: ExportFormat, range?: DateRange) => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<PickerRange | undefined>();

  async function run(fmt: ExportFormat, range?: DateRange) {
    if (busy) return;
    setBusy(true);
    try {
      await onExport(fmt, range);
      toast.success(fmt === "pdf" ? "Đã xuất báo cáo PDF" : "Đã xuất báo cáo Excel");
      setOpen(false);
    } catch (err) {
      console.error("Export report failed:", err);
      toast.error(`Không xuất được báo cáo. Vui lòng thử lại.${err instanceof Error ? ` ${err.message}` : ""}`);
    } finally {
      setBusy(false);
    }
  }

  const range: DateRange | undefined = picked?.from ? { from: iso(picked.from), to: iso(picked.to ?? picked.from) } : undefined;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" disabled={busy} aria-busy={busy} aria-label="Xuất báo cáo">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Xuất báo cáo
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void run("pdf")}>
            <FileText className="h-4 w-4" /> Xuất PDF
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run("xlsx")}>
            <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <CalendarRange className="h-4 w-4" /> Chọn khoảng ngày…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-fit">
          <DialogHeader>
            <DialogTitle>Xuất báo cáo theo khoảng ngày</DialogTitle>
            <DialogDescription>
              {picked?.from
                ? `Từ ${format(picked.from, "dd/MM/yyyy")} đến ${format(picked.to ?? picked.from, "dd/MM/yyyy")}`
                : "Chọn ngày bắt đầu và ngày kết thúc."}
            </DialogDescription>
          </DialogHeader>
          <Calendar
            mode="range"
            numberOfMonths={2}
            selected={picked}
            onSelect={setPicked}
            locale={vi}
            className={cn("p-3 pointer-events-auto")}
          />
          <DialogFooter>
            <Button variant="outline" disabled={!range || busy} onClick={() => range && void run("pdf", range)}>
              <FileText className="h-4 w-4" /> Xuất PDF
            </Button>
            <Button disabled={!range || busy} onClick={() => range && void run("xlsx", range)}>
              <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
