import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ExportFormat } from "@/lib/export-report";

export function ExportReportButton({ onExport }: { onExport: (format: ExportFormat) => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function run(format: ExportFormat) {
    if (busy) return;
    setBusy(true);
    try {
      await onExport(format);
      toast.success(format === "pdf" ? "Đã xuất báo cáo PDF" : "Đã xuất báo cáo Excel");
    } catch {
      toast.error("Không xuất được báo cáo. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }
  return (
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
