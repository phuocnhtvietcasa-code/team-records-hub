import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { canWriteRecords } from "./finance";

export type Employee = Database["public"]["Tables"]["employees"]["Row"];
export type SalesRecord = Database["public"]["Tables"]["sales_records"]["Row"];
export type SalesRecordInsert = Database["public"]["Tables"]["sales_records"]["Insert"];
export type CustomerDeposit = Database["public"]["Tables"]["customer_deposits"]["Row"];
export type CustomerDepositInsert = Database["public"]["Tables"]["customer_deposits"]["Insert"];
export type DepositAllocation = Database["public"]["Tables"]["deposit_allocations"]["Row"];
export type DepositAllocationInput = Pick<DepositAllocation, "deposit_id" | "applied_amount">;
export type AppRole = Database["public"]["Enums"]["app_role"];

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  manager: "Quản lý",
  director: "Ban Giám Đốc",
  staff: "Nhân viên",
};

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    const user = u.user;
    if (!user) return null;
    const [{ data: roles }, { data: emp }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.from("employees").select("*").eq("user_id", user.id).maybeSingle(),
    ]);
    const r = (roles ?? []).map((x) => x.role);
    const role: AppRole = r.includes("admin") ? "admin" : r.includes("manager") ? "manager" : r.includes("director") ? "director" : "staff";
    return { id: user.id, email: user.email ?? "", role, employee: emp as Employee | null };
  },
});

export function useMe() {
  const { data } = useSuspenseQuery(meQuery);
  const role = data?.role ?? "staff";
  return {
    me: data,
    role,
    isAdmin: role === "admin",
    canManage: role === "admin" || role === "manager" || role === "director",
    canWrite: canWriteRecords(role),
  };
}

export const employeesQuery = queryOptions({
  queryKey: ["employees"],
  queryFn: async () => {
    const { data, error } = await supabase.from("employees").select("*").order("code");
    if (error) throw error;
    return data;
  },
});

export const recordsQuery = queryOptions({
  queryKey: ["records"],
  queryFn: async () => {
    const all: SalesRecord[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("sales_records")
        .select("*")
        .order("record_date", { ascending: false })
        .range(from, from + 999);
      if (error) throw error;
      all.push(...data);
      if (data.length < 1000) break;
    }
    return all;
  },
});

export function useEmployees() {
  return useQuery(employeesQuery);
}
export function useRecords() {
  return useQuery(recordsQuery);
}

function shouldRetryDepositQuery(failureCount: number, error: unknown): boolean {
  const value = error as { code?: unknown; status?: unknown; message?: unknown; details?: unknown; hint?: unknown };
  const nonRetryableCodes = ["PGRST205", "42P01", "42501", "PGRST301"];
  const message = [value?.message, value?.details, value?.hint]
    .filter((part): part is string => typeof part === "string")
    .join(" ");
  if (nonRetryableCodes.includes(String(value?.code)) || [401, 403, 404].includes(Number(value?.status)) || /404|not found|could not find|does not exist|schema cache|permission denied|forbidden/i.test(message)) return false;
  return failureCount < 1;
}

export const customerDepositsQuery = queryOptions({
  queryKey: ["customer-deposits"],
  retry: shouldRetryDepositQuery,
  refetchOnWindowFocus: false,
  queryFn: async () => {
    const all: CustomerDeposit[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("customer_deposits").select("*").order("deposit_date", { ascending: false }).order("id").range(from, from + 999);
      if (error) throw error;
      all.push(...data);
      if (data.length < 1000) return all;
    }
  },
});

export const depositAllocationsQuery = queryOptions({
  queryKey: ["deposit-allocations"],
  retry: shouldRetryDepositQuery,
  refetchOnWindowFocus: false,
  queryFn: async () => {
    const all: DepositAllocation[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("deposit_allocations").select("*").order("id").range(from, from + 999);
      if (error) throw error;
      all.push(...data);
      if (data.length < 1000) return all;
    }
  },
});

export async function upsertCustomerDeposit(deposit: CustomerDepositInsert): Promise<CustomerDeposit> {
  const { data, error } = await supabase.from("customer_deposits").upsert(deposit, { onConflict: "id" }).select().single();
  if (error) throw error;
  return data;
}

export async function deleteCustomerDeposit(id: string): Promise<void> {
  const { error } = await supabase.from("customer_deposits").delete().eq("id", id);
  if (error) throw error;
}

/** Atomically replaces the full allocation set through the admin-only SQL RPC. */
export async function replaceDepositAllocations(salesRecordId: string, allocations: readonly DepositAllocationInput[]): Promise<void> {
  const { error } = await supabase.rpc("replace_deposit_allocations", {
    _sales_record_id: salesRecordId,
    _allocations: allocations.map(({ deposit_id, applied_amount }) => ({ deposit_id, applied_amount })),
  });
  if (error) throw error;
}

export const kpiTargetsQuery = queryOptions({
  queryKey: ["kpi-targets"],
  queryFn: async () => {
    const { data, error } = await supabase.from("kpi_targets").select("*").order("target_year", { ascending: false });
    if (error) throw error;
    return data;
  },
});
export function useKpiTargets() {
  return useQuery(kpiTargetsQuery);
}
