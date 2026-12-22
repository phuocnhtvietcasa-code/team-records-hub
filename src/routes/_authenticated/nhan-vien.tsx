import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeftRight, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/MoneyInput";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ROLE_LABELS, useEmployees, useKpiTargets, useMe, type AppRole, type Employee } from "@/lib/data";
import { formatVND, parseMoneyInput } from "@/lib/finance";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/nhan-vien")({
  head: () => ({
    meta: [
      { title: "Nhân viên — Báo cáo Doanh số & Công nợ" },
      { name: "description", content: "Quản lý nhân viên, mục tiêu và phân quyền tài khoản." },
      { property: "og:title", content: "Nhân viên — Báo cáo Doanh số & Công nợ" },
      { property: "og:description", content: "Quản lý nhân viên, mục tiêu và phân quyền tài khoản." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EmployeesPage,
});

type EmpForm = Pick<Employee, "code" | "full_name" | "department" | "position" | "monthly_target" | "team" | "team_role">;
const blank: EmpForm = { code: "", full_name: "", department: "Kinh doanh", position: "Nhân viên", monthly_target: 300_000_000, team: "", team_role: "member" };

function EmployeesPage() {
  const { isAdmin } = useMe();
  const { data: employees = [] } = useEmployees();
  const { data: targets = [] } = useKpiTargets();
  const { data: adminUsers = [] } = useQuery({ queryKey: ["admin-users"], queryFn: async () => { const { data, error } = await supabase.rpc("admin_list_users"); if (error) throw error; return data; }, enabled: isAdmin });
  const qc = useQueryClient();
  const [edit, setEdit] = useState<{ id?: string; v: EmpForm } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState("employees");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [team, setTeam] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [employeePage, setEmployeePage] = useState(1);
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();
  const employeeRows = useMemo(() => employees.filter((e) => {
    const q = employeeSearch.trim().toLocaleLowerCase("vi");
    return (!q || `${e.code} ${e.full_name}`.toLocaleLowerCase("vi").includes(q)) &&
      (department === "all" || e.department === department) && (team === "all" || e.team === team) &&
      (accountFilter === "all" || (accountFilter === "linked" ? !!e.user_id : !e.user_id));
  }), [employees, employeeSearch, department, team, accountFilter]);
  const employeePages = Math.max(1, Math.ceil(employeeRows.length / 20));
  const visibleEmployeePage = Math.min(employeePage, employeePages);

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    // KPI targets have no cascade from employees; clear them first, records cascade automatically.
    await supabase.from("kpi_targets").delete().eq("employee_id", deleteTarget.id);
    const { error } = await supabase.from("employees").delete().eq("id", deleteTarget.id);
    setDeleting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Đã xóa nhân viên ${deleteTarget.full_name}`);
    setDeleteTarget(null);
    qc.invalidateQueries({ queryKey: ["employees"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["records"] });
    qc.invalidateQueries({ queryKey: ["kpi-targets"] });
  }

  async function save() {
    if (!edit || !isAdmin) return;
    const values = { ...edit.v, team: edit.v.team.trim() };
    const q = edit.id
      ? supabase.from("employees").update(values).eq("id", edit.id)
      : supabase.from("employees").insert(values);
    const { error } = await q;
    if (error) {
      toast.error(error.message.includes("duplicate") ? "Mã nhân viên đã tồn tại" : error.message);
      return;
    }
    toast.success(edit.id ? "Đã cập nhật nhân viên" : "Đã thêm nhân viên");
    setEdit(null);
    qc.invalidateQueries({ queryKey: ["employees"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["records"] });
    qc.invalidateQueries({ queryKey: ["kpi-targets"] });
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold sm:text-3xl">Nhân viên</h1>
      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto">
          <TabsTrigger value="employees" className="min-w-[150px] flex-1 py-2.5">Hồ sơ nhân viên ({employees.length})</TabsTrigger>
          <TabsTrigger value="kpi" className="min-w-[150px] flex-1 py-2.5">Mục tiêu KPI</TabsTrigger>
          {isAdmin && <TabsTrigger value="accounts" className="min-w-[170px] flex-1 py-2.5">Tài khoản &amp; phân quyền ({adminUsers.length})</TabsTrigger>}
        </TabsList>
        <TabsContent value="employees" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Input aria-label="Tìm mã hoặc tên nhân viên" placeholder="Mã NV, họ và tên" className="h-9 w-full sm:w-52" value={employeeSearch} onChange={(e) => { setEmployeeSearch(e.target.value); setEmployeePage(1); }} />
              <Select value={department} onValueChange={(v) => { setDepartment(v); setEmployeePage(1); }}><SelectTrigger className="h-9 w-40"><SelectValue placeholder="Phòng ban" /></SelectTrigger><SelectContent><SelectItem value="all">Mọi phòng ban</SelectItem>{[...new Set(employees.map((e) => e.department).filter(Boolean))].map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent></Select>
              <Select value={team} onValueChange={(v) => { setTeam(v); setEmployeePage(1); }}><SelectTrigger className="h-9 w-36"><SelectValue placeholder="Team" /></SelectTrigger><SelectContent><SelectItem value="all">Mọi team</SelectItem>{[...new Set(employees.map((e) => e.team).filter(Boolean))].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select>
              <Select value={accountFilter} onValueChange={(v) => { setAccountFilter(v); setEmployeePage(1); }}><SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Tài khoản: Tất cả</SelectItem><SelectItem value="linked">Đã liên kết</SelectItem><SelectItem value="unlinked">Chưa liên kết</SelectItem></SelectContent></Select>
            </div>
            {isAdmin && <Button onClick={() => setEdit({ v: { ...blank, code: `NV${String(employees.length + 1).padStart(3, "0")}` } })}><Plus className="h-4 w-4" /> Thêm nhân viên</Button>}
          </div>
      <div className="min-w-0 max-w-full overflow-auto overscroll-x-contain rounded-xl border bg-card shadow-card" tabIndex={0} role="region" aria-label="Danh sách nhân viên">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr><th className="p-3">Mã NV</th><th>Họ và tên</th><th>Phòng ban</th><th>Chức vụ</th><th className="px-3">Team</th><th className="pr-3">Team Role</th><th className="px-4 text-right">Mục tiêu tháng</th><th className="px-3">Tài khoản</th><th></th></tr>
          </thead>
          <tbody>
            {employeeRows.slice((visibleEmployeePage - 1) * 20, visibleEmployeePage * 20).map((e) => {
              const employeeKpi = targets.find((t) => t.employee_id === e.id && t.target_year === currentYear && t.period === "month" && t.period_no === currentMonth);
              return (
              <tr key={e.id} className="border-t">
                <td className="p-3 font-medium">{e.code}</td>
                <td>{e.full_name}</td>
                <td>{e.department}</td>
                <td>{e.position}</td>
                <td className="px-3">{e.team || "—"}</td>
                <td className="pr-3 whitespace-nowrap">{e.team_role === "leader" ? "Trưởng nhóm" : "Thành viên"}</td>
                <td className="whitespace-nowrap px-4 text-right font-medium" title={`KPI tháng ${currentMonth}/${currentYear}`}>{employeeKpi ? formatVND(employeeKpi.amount) : "—"}</td>
                <td className="px-3">{e.user_id ? <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800">Đã liên kết</span> : isAdmin ? <button type="button" className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800" onClick={() => setTab("accounts")}>Chưa liên kết</button> : <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">Chưa liên kết</span>}</td>
                <td className="pr-3 text-right">
                  {isAdmin && (
                    <div className="flex items-center justify-end gap-1">
                      <Button size="icon" variant="ghost" aria-label="Sửa" onClick={() => setEdit({ id: e.id, v: { code: e.code, full_name: e.full_name, department: e.department, position: e.position, monthly_target: e.monthly_target, team: e.team, team_role: e.team_role } })}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Xóa" className="text-destructive hover:text-destructive" onClick={() => setDeleteTarget(e)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground"><span>{employeeRows.length} hồ sơ · trang {visibleEmployeePage}/{employeePages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={visibleEmployeePage <= 1} onClick={() => setEmployeePage((p) => p - 1)}>Trước</Button><Button size="sm" variant="outline" disabled={visibleEmployeePage >= employeePages} onClick={() => setEmployeePage((p) => p + 1)}>Sau</Button></div></div>
        </TabsContent>
        <TabsContent value="kpi"><KpiMatrix employees={employees} isAdmin={isAdmin} /></TabsContent>
        {isAdmin && <TabsContent value="accounts"><UserRoles employees={employees} /></TabsContent>}
      </Tabs>

      <Dialog open={isAdmin && !!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit?.id ? "Sửa nhân viên" : "Thêm nhân viên"}</DialogTitle></DialogHeader>
          {edit && (
            <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); save(); }}>
              {([["code", "Mã nhân viên"], ["full_name", "Họ và tên"], ["department", "Phòng ban"], ["position", "Chức vụ"]] as const).map(([k, l]) => (
                <div key={k} className="space-y-1">
                  <Label>{l}</Label>
                  <Input required list={k === "department" ? "employee-departments" : k === "position" ? "employee-positions" : undefined} value={edit.v[k]} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, [k]: e.target.value } })} />
                  {k === "department" && <datalist id="employee-departments">{[...new Set(employees.map((e) => e.department).filter(Boolean))].map((value) => <option key={value} value={value} />)}</datalist>}
                  {k === "position" && <datalist id="employee-positions">{[...new Set(employees.map((e) => e.position).filter(Boolean))].map((value) => <option key={value} value={value} />)}</datalist>}
                </div>
              ))}
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="employee-team">Team (Tên nhóm)</Label><Input id="employee-team" value={edit.v.team} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, team: e.target.value } })} /></div>
                <div className="space-y-1"><Label htmlFor="employee-team-role">Team Role</Label><Select value={edit.v.team_role} onValueChange={(team_role) => setEdit({ ...edit, v: { ...edit.v, team_role } })}><SelectTrigger id="employee-team-role"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="member">Thành viên</SelectItem><SelectItem value="leader">Trưởng nhóm</SelectItem></SelectContent></Select></div>
              </div>
              <div className="space-y-1">
                <Label>Mục tiêu tháng (VNĐ)</Label>
                <MoneyInput value={edit.v.monthly_target} onValueChange={(amount) => setEdit({ ...edit, v: { ...edit.v, monthly_target: amount } })} />
              </div>
              <Button type="submit" className="w-full">Lưu</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o && !deleting) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Bạn có chắc chắn muốn xóa nhân viên này không?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget && `${deleteTarget.full_name}${deleteTarget.user_id ? " (đã liên kết tài khoản)" : ""}: toàn bộ phiếu doanh số và mục tiêu KPI của nhân viên này cũng sẽ bị xóa. Hành động này không thể hoàn tác.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Hủy</AlertDialogCancel>
            <Button variant="destructive" disabled={deleting} onClick={confirmDelete}><Trash2 className="h-4 w-4" />{deleting ? "Đang xóa..." : "Xóa nhân viên"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function KpiMatrix({ employees, isAdmin }: { employees: Employee[]; isAdmin: boolean }) {
  const qc = useQueryClient();
  const { data: targets = [] } = useKpiTargets();
  const [year, setYear] = useState(new Date().getFullYear());
  const [view, setView] = useState<"first" | "second" | "year">("year");
  const [search, setSearch] = useState("");
  const [showEmpty, setShowEmpty] = useState(true);
  const [editing, setEditing] = useState<{ employeeId: string | null; month: number; value: string; token: number } | null>(null);
  const savingRef = useRef(new Set<number>());
  const editTokenRef = useRef(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickTarget, setQuickTarget] = useState("company");
  const [quickStart, setQuickStart] = useState(1);
  const [quickEnd, setQuickEnd] = useState(12);
  const [quickBase, setQuickBase] = useState(0);
  const [quickGrowth, setQuickGrowth] = useState(0);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyFrom, setCopyFrom] = useState(year - 1);
  const [copyTo, setCopyTo] = useState(year);
  const [copyAdjust, setCopyAdjust] = useState(0);
  const [copySkip, setCopySkip] = useState(true);
  const [busy, setBusy] = useState(false);
  const yearOptions = Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - 4 + i);
  const visibleMonths = view === "year" ? Array.from({ length: 12 }, (_, i) => i + 1) : Array.from({ length: 6 }, (_, i) => i + (view === "second" ? 7 : 1));
  const monthTarget = (employeeId: string | null, month: number, targetYear = year) => targets.find((t) => t.employee_id === employeeId && t.target_year === targetYear && t.period === "month" && t.period_no === month);
  const employeesShown = employees.filter((e) => (!search || `${e.code} ${e.full_name}`.toLocaleLowerCase("vi").includes(search.toLocaleLowerCase("vi"))) && (showEmpty || Array.from({ length: 12 }, (_, i) => monthTarget(e.id, i + 1)).some(Boolean)));
  const cellCount = Array.from({ length: 12 }, (_, i) => monthTarget(null, i + 1)).filter(Boolean).length;
  const quickPreview = Array.from({ length: Math.max(0, quickEnd - quickStart + 1) }, (_, i) => Math.round(quickBase * (1 + quickGrowth / 100) ** i)).reduce((a, b) => a + b, 0);
  function getCopySourceRows(sourceYear: number, targetYear: number, skipExisting: boolean) {
    const sourceByKey = new Map<string, typeof targets[number]>();
    for (const target of targets) {
      if (target.target_year !== sourceYear || target.period !== "month" || (target.employee_id != null && !employees.some((employee) => employee.id === target.employee_id))) continue;
      sourceByKey.set(`${target.employee_id ?? "company"}:${target.period_no}`, target);
    }
    return [...sourceByKey.values()].filter((target) => !skipExisting || !targets.some((existing) => existing.target_year === targetYear && existing.period === "month" && existing.period_no === target.period_no && existing.employee_id === target.employee_id));
  }
  const copyCount = getCopySourceRows(copyFrom, copyTo, copySkip).length;
  const refresh = () => qc.invalidateQueries({ queryKey: ["kpi-targets"] });
  useEffect(() => {
    editTokenRef.current += 1;
    setEditing(null);
  }, [year, view]);
  async function writeMonth(employeeId: string | null, month: number, amount: number) {
    const found = targets.filter((t) => t.employee_id === employeeId && t.target_year === year && t.period === "month" && t.period_no === month);
    if (amount <= 0) {
      if (found.some((t) => t.amount > 0) && !window.confirm(`Xóa KPI tháng ${month}/${year}?`)) return false;
      for (const target of found) {
        const { error } = await supabase.from("kpi_targets").delete().eq("id", target.id);
        if (error) throw error;
      }
      return true;
    }
    if (found[0]) {
      const { error } = await supabase.from("kpi_targets").update({ amount }).eq("id", found[0].id);
      if (error) throw error;
      for (const duplicate of found.slice(1)) {
        const { error: deleteError } = await supabase.from("kpi_targets").delete().eq("id", duplicate.id);
        if (deleteError) throw deleteError;
      }
    } else {
      const { error } = await supabase.from("kpi_targets").insert({ employee_id: employeeId, target_year: year, period: "month", period_no: month, amount });
      if (error) throw error;
    }
    return true;
  }
  async function saveCell(employeeId: string | null, month: number, value: string, token: number, advance = false) {
    if (savingRef.current.has(token)) return;
    savingRef.current.add(token);
    const found = targets.filter((target) => target.employee_id === employeeId && target.target_year === year && target.period === "month" && target.period_no === month);
    const amount = parseMoneyInput(value);
    if ((found.length === 1 && amount === found[0]!.amount) || (found.length === 0 && amount <= 0)) {
      if (editTokenRef.current === token) setEditing(null);
      return;
    }
    try {
      const ok = await writeMonth(employeeId, month, amount);
      if (!ok) {
        if (editTokenRef.current === token) {
          const nextToken = ++editTokenRef.current;
          setEditing({ employeeId, month, value, token: nextToken });
        }
        return;
      }
      await refresh();
      if (editTokenRef.current !== token) return;
      if (advance) {
        const index = visibleMonths.indexOf(month);
        const nextMonth = index >= 0 && index < visibleMonths.length - 1 ? visibleMonths[index + 1] : undefined;
        if (nextMonth !== undefined) {
          const nextToken = ++editTokenRef.current;
          setEditing({ employeeId, month: nextMonth, value: String(monthTarget(employeeId, nextMonth)?.amount ?? ""), token: nextToken });
        } else setEditing(null);
      } else setEditing(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không lưu được KPI");
      if (editTokenRef.current === token) setEditing({ employeeId, month, value, token: ++editTokenRef.current });
    }
  }
  async function saveQuick() {
    if (!Number.isFinite(quickBase) || quickBase < 0 || !Number.isFinite(quickGrowth) || quickEnd < quickStart) {
      toast.error("Vui lòng kiểm tra số tiền, tăng trưởng và khoảng tháng.");
      return;
    }
    const quickEmployeeId = quickTarget === "company" ? null : quickTarget;
    const plannedAmounts = Array.from({ length: Math.max(0, quickEnd - quickStart + 1) }, (_, index) => Math.round(quickBase * (1 + quickGrowth / 100) ** index));
    if (plannedAmounts.some((amount) => !Number.isFinite(amount))) {
      toast.error("Mức tăng trưởng tạo ra giá trị KPI không hợp lệ.");
      return;
    }
    const clearsExisting = plannedAmounts.some((amount, index) => amount <= 0 && targets.some((target) => target.employee_id === quickEmployeeId && target.target_year === year && target.period === "month" && target.period_no === quickStart + index));
    if (clearsExisting && !window.confirm("Mức KPI bằng 0 sẽ xóa KPI hiện có trong khoảng tháng đã chọn. Bạn có chắc muốn tiếp tục?")) return;
    setBusy(true);
    let writeRan = false;
    try {
      let index = 0;
      for (let month = quickStart; month <= quickEnd; month++) {
        const amount = plannedAmounts[index++] ?? 0;
        const found = targets.filter((t) => t.employee_id === quickEmployeeId && t.target_year === year && t.period === "month" && t.period_no === month);
        if (amount <= 0) { for (const t of found) { writeRan = true; const { error } = await supabase.from("kpi_targets").delete().eq("id", t.id); if (error) throw error; } }
        else if (found[0]) {
          if (found[0].amount !== amount) { writeRan = true; const { error } = await supabase.from("kpi_targets").update({ amount }).eq("id", found[0].id); if (error) throw error; }
          for (const duplicate of found.slice(1)) { writeRan = true; const { error: deleteError } = await supabase.from("kpi_targets").delete().eq("id", duplicate.id); if (deleteError) throw deleteError; }
        }
        else { writeRan = true; const { error } = await supabase.from("kpi_targets").insert({ employee_id: quickEmployeeId, target_year: year, period: "month", period_no: month, amount }); if (error) throw error; }
      }
      setQuickOpen(false); toast.success("Đã lưu KPI nhanh");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Không lưu được KPI"); }
    finally { if (writeRan) await refresh(); setBusy(false); }
  }
  async function copyYear() {
    if (!Number.isFinite(copyFrom) || !Number.isFinite(copyTo) || copyFrom === copyTo || !Number.isFinite(copyAdjust) || !yearOptions.includes(copyFrom) || !yearOptions.includes(copyTo)) {
      toast.error("Chọn hai năm hợp lệ khác nhau và mức điều chỉnh hợp lệ.");
      return;
    }
    setBusy(true);
    let writeRan = false;
    try {
      const source = getCopySourceRows(copyFrom, copyTo, copySkip);
      for (const t of source) {
        const found = targets.find((other) => other.target_year === copyTo && other.period === "month" && other.period_no === t.period_no && other.employee_id === t.employee_id);
        const amount = Math.round(t.amount * (1 + copyAdjust / 100));
        if (found) {
          if (found.amount !== amount) { writeRan = true; const { error } = await supabase.from("kpi_targets").update({ amount }).eq("id", found.id); if (error) throw error; }
          const duplicates = targets.filter((other) => other.target_year === copyTo && other.period === "month" && other.period_no === t.period_no && other.employee_id === t.employee_id && other.id !== found.id);
          for (const duplicate of duplicates) { writeRan = true; const { error: deleteError } = await supabase.from("kpi_targets").delete().eq("id", duplicate.id); if (deleteError) throw deleteError; }
        }
        else { writeRan = true; const { error } = await supabase.from("kpi_targets").insert({ employee_id: t.employee_id, target_year: copyTo, period: "month", period_no: t.period_no, amount }); if (error) throw error; }
      }
      setYear(copyTo); setCopyOpen(false); toast.success("Đã sao chép KPI năm trước");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Không sao chép được KPI"); }
    finally { if (writeRan) await refresh(); setBusy(false); }
  }
  const moneyCell = (employeeId: string | null, month: number) => {
    const target = monthTarget(employeeId, month);
    if (!isAdmin) return <span className={target ? "" : "text-muted-foreground"}>{target ? formatVND(target.amount) : "—"}</span>;
    const active = editing?.employeeId === employeeId && editing.month === month;
    if (active) return <Input autoFocus aria-label={`KPI tháng ${month}`} className="h-8 min-w-28 text-right" value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} onBlur={() => void saveCell(employeeId, month, editing.value, editing.token)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); savingRef.current.add(editing.token); editTokenRef.current += 1; setEditing(null); } if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); void saveCell(employeeId, month, editing.value, editing.token, true); } }} />;
    return <button className={`w-full rounded px-2 py-1 text-right hover:bg-muted ${target ? "font-medium" : "text-muted-foreground"}`} title={target ? formatVND(target.amount) : "Thêm KPI"} onClick={() => setEditing({ employeeId, month, value: String(target?.amount ?? ""), token: ++editTokenRef.current })}>{target ? (view === "year" ? compactMoney(target.amount) : formatVND(target.amount)) : "—"}</button>;
  };
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}><SelectTrigger className="h-9 w-28"><SelectValue /></SelectTrigger><SelectContent>{yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select>
      <div className="flex rounded-md border p-0.5">{([["first", "T1–T6"], ["second", "T7–T12"], ["year", "Cả năm"]] as const).map(([value, label]) => <Button key={value} size="sm" variant={view === value ? "secondary" : "ghost"} className="h-8" onClick={() => setView(value)}>{label}</Button>)}</div>
      <Input className="h-9 w-full sm:w-48" placeholder="Tìm đối tượng..." aria-label="Tìm đối tượng KPI" value={search} onChange={(e) => setSearch(e.target.value)} />
      <label className="flex items-center gap-2 whitespace-nowrap text-sm"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />Hiện nhân viên chưa có KPI</label>
      <div className="ml-auto flex gap-2">{isAdmin && <><Button size="sm" variant="outline" onClick={() => { setCopyFrom(year - 1); setCopyTo(year); setCopyOpen(true); }}><ArrowLeftRight className="h-4 w-4" /> Sao chép năm trước</Button><Button size="sm" onClick={() => { setQuickTarget("company"); setQuickOpen(true); }}><Plus className="h-4 w-4" /> Nhập KPI nhanh</Button></>}</div>
    </div>
    <div className="overflow-auto rounded-xl border bg-card shadow-card" role="region" aria-label="Ma trận KPI" tabIndex={0}><table className="w-full min-w-max border-separate border-spacing-0 text-sm">
      <thead className="sticky top-0 z-20 bg-muted text-xs text-muted-foreground"><tr><th className="sticky left-0 z-30 min-w-52 bg-muted p-3 text-left">Đối tượng</th>{visibleMonths.map((m) => <th key={m} className="min-w-32 px-2 py-3 text-right">T{m}</th>)}<th className="sticky right-0 z-30 min-w-36 bg-muted px-3 text-right">Cả năm</th></tr></thead>
      <tbody>
        <tr className="border-t bg-blue-50 font-semibold dark:bg-blue-950"><td className="sticky left-0 z-10 border-t bg-blue-50 p-3 dark:bg-blue-950">Tổng công ty</td>{visibleMonths.map((m) => <td key={m} className="border-t px-1">{moneyCell(null, m)}</td>)}<td className="sticky right-0 z-10 border-t bg-blue-50 px-3 text-right dark:bg-blue-950" title={formatVND(Array.from({ length: 12 }, (_, i) => monthTarget(null, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0))}>{view === "year" ? compactMoney(Array.from({ length: 12 }, (_, i) => monthTarget(null, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0)) : formatVND(Array.from({ length: 12 }, (_, i) => monthTarget(null, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0))}</td></tr>
        <tr className="bg-slate-50 text-xs text-muted-foreground dark:bg-slate-900"><td className="sticky left-0 z-10 border-t bg-slate-50 p-3 italic dark:bg-slate-900">Tổng KPI cá nhân</td>{visibleMonths.map((m) => { const total = employees.reduce((sum, e) => sum + (monthTarget(e.id, m)?.amount ?? 0), 0); return <td key={m} className="border-t px-3 py-2 text-right" title={formatVND(total)}>{view === "year" ? compactMoney(total) : formatVND(total)}</td>; })}<td className="sticky right-0 z-10 border-t bg-slate-50 px-3 text-right dark:bg-slate-900" title={formatVND(employees.reduce((sum, e) => sum + Array.from({ length: 12 }, (_, i) => monthTarget(e.id, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0), 0))}>{view === "year" ? compactMoney(employees.reduce((sum, e) => sum + Array.from({ length: 12 }, (_, i) => monthTarget(e.id, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0), 0)) : formatVND(employees.reduce((sum, e) => sum + Array.from({ length: 12 }, (_, i) => monthTarget(e.id, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0), 0))}</td></tr>
        {employeesShown.map((e) => <tr key={e.id} className="hover:bg-muted/30"><td className="sticky left-0 z-10 border-t bg-card p-3"><span className="font-medium">{e.full_name}</span><span className="ml-2 text-xs text-muted-foreground">{e.code}</span></td>{visibleMonths.map((m) => <td key={m} className="border-t px-1">{moneyCell(e.id, m)}</td>)}<td className="sticky right-0 z-10 border-t bg-card px-3 text-right font-medium" title={formatVND(Array.from({ length: 12 }, (_, i) => monthTarget(e.id, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0))}>{view === "year" ? compactMoney(Array.from({ length: 12 }, (_, i) => monthTarget(e.id, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0)) : formatVND(Array.from({ length: 12 }, (_, i) => monthTarget(e.id, i + 1)?.amount ?? 0).reduce((a, b) => a + b, 0))}</td></tr>)}
      </tbody>
    </table></div>
    <Dialog open={quickOpen} onOpenChange={setQuickOpen}><DialogContent><DialogHeader><DialogTitle>Nhập KPI nhanh · {year}</DialogTitle></DialogHeader><div className="space-y-3">
      <div className="space-y-1"><Label>Đối tượng</Label><Select value={quickTarget} onValueChange={setQuickTarget}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="company">Tổng công ty</SelectItem>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}</SelectContent></Select></div>
      <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label>Từ tháng</Label><Select value={String(quickStart)} onValueChange={(v) => { setQuickStart(Number(v)); if (Number(v) > quickEnd) setQuickEnd(Number(v)); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <SelectItem key={m} value={String(m)}>Tháng {m}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1"><Label>Đến tháng</Label><Select value={String(quickEnd)} onValueChange={(v) => setQuickEnd(Number(v))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => m >= quickStart).map((m) => <SelectItem key={m} value={String(m)}>Tháng {m}</SelectItem>)}</SelectContent></Select></div></div>
      <div className="space-y-1"><Label>Mức cơ bản mỗi tháng (VNĐ)</Label><MoneyInput value={quickBase} onValueChange={setQuickBase} /></div><div className="space-y-1"><Label>Tăng trưởng tháng (%)</Label><Input type="number" value={quickGrowth} onChange={(e) => setQuickGrowth(Number(e.target.value))} /></div><p className="rounded-lg bg-muted p-3 text-sm">Tổng dự kiến: <strong>{formatVND(quickPreview)}</strong></p><Button className="w-full" disabled={busy} onClick={() => void saveQuick()}>{busy ? "Đang lưu..." : "Lưu KPI"}</Button>
    </div></DialogContent></Dialog>
    <Dialog open={copyOpen} onOpenChange={setCopyOpen}><DialogContent><DialogHeader><DialogTitle>Sao chép KPI năm trước</DialogTitle></DialogHeader><div className="space-y-3"><div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label>Năm nguồn</Label><Select value={String(copyFrom)} onValueChange={(v) => setCopyFrom(Number(v))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1"><Label>Năm đích</Label><Select value={String(copyTo)} onValueChange={(v) => setCopyTo(Number(v))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select></div></div><div className="space-y-1"><Label>Điều chỉnh (%)</Label><Input type="number" value={copyAdjust} onChange={(e) => setCopyAdjust(Number(e.target.value))} /></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={copySkip} onChange={(e) => setCopySkip(e.target.checked)} />Bỏ qua tháng đã có KPI</label><p className="rounded-lg bg-muted p-3 text-sm">Sẽ sao chép <strong>{copyCount}</strong> tháng KPI.</p><Button className="w-full" disabled={busy || copyFrom === copyTo} onClick={() => void copyYear()}>{busy ? "Đang sao chép..." : "Sao chép KPI"}</Button></div></DialogContent></Dialog>
    {!cellCount && <p className="text-sm text-muted-foreground">Chưa có KPI công ty cho năm {year}.</p>}
  </section>;
}

function compactMoney(amount: number) {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 0 })} tr`;
  return formatVND(amount);
}

function UserRoles({ employees }: { employees: Employee[] }) {
  const qc = useQueryClient();
  const { me } = useMe();
  const meId = me?.id;
  const [delUser, setDelUser] = useState<{ user_id: string; email: string } | null>(null);
  const [pwUser, setPwUser] = useState<{ user_id: string; email: string } | null>(null);
  const [pw, setPw] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [linkFilter, setLinkFilter] = useState("all");
  const [page, setPage] = useState(1);
  async function resetPassword() {
    if (!pwUser || pwSaving) return;
    if (pw.length < 6) { toast.error("Mật khẩu phải có ít nhất 6 ký tự"); return; }
    setPwSaving(true);
    const { error } = await supabase.rpc("admin_reset_password", { _user_id: pwUser.user_id, _password: pw });
    setPwSaving(false);
    if (error) toast.error(error.message); else { toast.success("Đã đặt lại mật khẩu"); setPwUser(null); setPw(""); }
  }
  async function deleteUser() {
    if (!delUser) return;
    const { error } = await supabase.rpc("admin_delete_user", { _user_id: delUser.user_id });
    if (error) toast.error(error.message); else { toast.success("Đã xóa tài khoản"); setDelUser(null); refresh(); }
  }
  const { data: users = [] } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_users");
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-users"] });
    qc.invalidateQueries({ queryKey: ["employees"] });
    qc.invalidateQueries({ queryKey: ["me"] });
  };
  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLocaleLowerCase("vi");
    return (!q || `${u.email} ${u.employee_id ? employees.find((e) => e.id === u.employee_id)?.full_name ?? "" : ""}`.toLocaleLowerCase("vi").includes(q)) &&
      (roleFilter === "all" || (u.role ?? "staff") === roleFilter) &&
      (linkFilter === "all" || (linkFilter === "linked" ? !!u.employee_id : !u.employee_id));
  });
  const userPages = Math.max(1, Math.ceil(filteredUsers.length / 15));
  const visiblePage = Math.min(page, userPages);

  return (
    <div className="rounded-xl border bg-card p-5 shadow-card">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">Admin · Toàn quyền</span><span className="rounded-full bg-blue-100 px-2.5 py-1 font-medium text-blue-800">Ban Giám Đốc · Xem toàn bộ</span><span className="rounded-full bg-violet-100 px-2.5 py-1 font-medium text-violet-800">Quản lý · Xem toàn bộ</span><span className="rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground">Nhân viên · Phiếu của mình</span></div>
      <div className="mb-3 flex flex-wrap gap-2"><Input className="h-9 w-full sm:w-56" placeholder="Email hoặc tên liên kết" aria-label="Tìm tài khoản" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /><Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v); setPage(1); }}><SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Vai trò: Tất cả</SelectItem>{(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}</SelectContent></Select><Select value={linkFilter} onValueChange={(v) => { setLinkFilter(v); setPage(1); }}><SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Liên kết: Tất cả</SelectItem><SelectItem value="linked">Đã liên kết</SelectItem><SelectItem value="unlinked">Chưa liên kết</SelectItem></SelectContent></Select></div>
      <div className="min-w-0 max-w-full overflow-x-auto overscroll-x-contain" tabIndex={0} role="region" aria-label="Tài khoản và phân quyền">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2">Email</th><th>Vai trò</th><th>Hồ sơ nhân viên</th><th></th></tr></thead>
        <tbody>
          {filteredUsers.slice((visiblePage - 1) * 15, visiblePage * 15).map((u) => (
            <tr key={u.user_id} className="border-t">
              <td className="py-2">{u.email}</td>
              <td className="py-2 pr-3">
                <Select
                  value={u.role ?? "staff"}
                  onValueChange={async (r) => {
                    const { error } = await supabase.rpc("admin_set_role", { _user_id: u.user_id, _role: r as AppRole });
                    if (error) toast.error(error.message); else { toast.success("Đã đổi vai trò"); refresh(); }
                  }}
                >
                  <SelectTrigger className={`w-36 ${u.role === "admin" ? "border-primary/30 bg-primary/5" : u.role === "director" ? "border-blue-200 bg-blue-50" : u.role === "manager" ? "border-violet-200 bg-violet-50" : "bg-muted/40"}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </td>
              <td className="py-2">
                <Select
                  value={u.employee_id ?? "none"}
                  onValueChange={async (eid) => {
                    const { error } = await supabase.rpc("admin_link_employee", { _user_id: u.user_id, _employee_id: (eid === "none" ? null : eid) as string });
                    if (error) toast.error(error.message); else { toast.success("Đã liên kết"); refresh(); }
                  }}
                >
                  <SelectTrigger className="min-w-[240px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— Chưa liên kết —</SelectItem>
                    {employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </td>
              <td className="py-2 text-right">
                {(u.role ?? "staff") === "staff" && !u.employee_id && <AlertTriangle className="mr-2 inline h-4 w-4 text-amber-600" aria-label="Nhân viên chưa liên kết hồ sơ" />}
                <Button size="icon" variant="ghost" aria-label={`Đặt lại mật khẩu ${u.email}`} title="Đặt lại mật khẩu" onClick={() => { setPwUser(u); setPw(""); }}>
                  <KeyRound className="h-4 w-4" />
                </Button>
                {u.user_id !== meId && (
                  <Button size="icon" variant="ghost" aria-label={`Xóa tài khoản ${u.email}`} className="text-destructive hover:text-destructive" onClick={() => setDelUser(u)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground"><span>{filteredUsers.length} tài khoản · trang {visiblePage}/{userPages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={visiblePage <= 1} onClick={() => setPage((p) => p - 1)}>Trước</Button><Button size="sm" variant="outline" disabled={visiblePage >= userPages} onClick={() => setPage((p) => p + 1)}>Sau</Button></div></div>
      <Dialog open={!!pwUser} onOpenChange={(o) => { if (!o) { setPwUser(null); setPw(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Đặt lại mật khẩu</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); resetPassword(); }}>
            <p className="text-sm text-muted-foreground">{pwUser?.email}</p>
            <div className="space-y-1">
              <Label htmlFor="new-password">Mật khẩu mới</Label>
              <Input id="new-password" type="password" autoComplete="new-password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            <Button type="submit" className="w-full" disabled={pwSaving}>{pwSaving ? "Đang lưu..." : "Lưu"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!delUser} onOpenChange={(o) => !o && setDelUser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xóa tài khoản này?</AlertDialogTitle>
            <AlertDialogDescription>{delUser?.email}: tài khoản sẽ bị xóa khỏi hệ thống và không thể đăng nhập nữa. Hồ sơ nhân viên và phiếu được giữ nguyên.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <Button variant="destructive" onClick={deleteUser}><Trash2 className="h-4 w-4" />Xóa tài khoản</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
