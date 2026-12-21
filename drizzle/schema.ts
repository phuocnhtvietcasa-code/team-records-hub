import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, numeric, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const appRole = pgEnum("app_role", ["admin", "manager", "staff", "director"]);

export const userRoles = pgTable("user_roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull(),
  role: appRole("role").notNull(),
}, (table) => [unique("user_roles_user_id_role_key").on(table.userId, table.role)]);

export const employees = pgTable("employees", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  fullName: text("full_name").notNull(),
  department: text("department").notNull().default(""),
  position: text("position").notNull().default(""),
  monthlyTarget: bigint("monthly_target", { mode: "number" }).notNull().default(0),
  userId: uuid("user_id").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  team: text("team").notNull().default(""),
  teamRole: text("team_role").notNull().default("member"),
}, (table) => [check("employees_team_role_valid", sql`${table.teamRole} IN ('leader','member')`), index("employees_team_idx").on(table.team)]);

export const salesRecords = pgTable("sales_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  recordDate: date("record_date").notNull().defaultNow(),
  voucherNo: text("voucher_no").notNull().unique(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  customer: text("customer").notNull().default(""),
  project: text("project").notNull().default(""),
  gross: bigint("gross", { mode: "number" }).notNull().default(0),
  discount: bigint("discount", { mode: "number" }).notNull().default(0),
  accessories: bigint("accessories", { mode: "number" }).notNull().default(0),
  vat: bigint("vat", { mode: "number" }).notNull().default(0),
  ktsCommission: bigint("kts_commission", { mode: "number" }).notNull().default(0),
  projectCost: bigint("project_cost", { mode: "number" }).notNull().default(0),
  nature: text("nature").notNull().default("ca_nhan"),
  deposit: bigint("deposit", { mode: "number" }).notNull().default(0),
  paymentAmount: numeric("payment_amount", { mode: "number" }).notNull().default(0),
  dueDate: date("due_date").notNull().default(sql`current_date + 30`),
  debtStatus: text("debt_status").notNull().default("chua_thanh_toan"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const kpiTargets = pgTable("kpi_targets", {
  id: uuid("id").defaultRandom().primaryKey(),
  employeeId: uuid("employee_id").references(() => employees.id),
  targetYear: integer("target_year").notNull(),
  period: text("period").notNull(),
  periodNo: integer("period_no").notNull().default(1),
  amount: bigint("amount", { mode: "number" }).notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("kpi_year_range", sql`${table.targetYear} BETWEEN 2000 AND 2200`),
  check("kpi_nonnegative", sql`${table.amount} >= 0`),
  check("kpi_period_valid", sql`(${table.period} = 'month' AND ${table.periodNo} BETWEEN 1 AND 12) OR (${table.period} = 'quarter' AND ${table.periodNo} BETWEEN 1 AND 4) OR (${table.period} = 'year' AND ${table.periodNo} = 1)`),
  uniqueIndex("kpi_target_period_unique").on(sql`COALESCE(${table.employeeId}, '00000000-0000-0000-0000-000000000000'::uuid)`, table.targetYear, table.period, table.periodNo),
]);

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  kind: text("kind").notNull(),
  recordId: uuid("record_id").references(() => salesRecords.id, { onDelete: "cascade" }),
  employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  notifDate: date("notif_date").notNull().default(sql`CURRENT_DATE`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check("notifications_kind_check", sql`${table.kind} IN ('kpi','soon','overdue')`)]);

export const notificationReads = pgTable("notification_reads", {
  notificationId: uuid("notification_id").notNull().references(() => notifications.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.notificationId, table.userId] })]);

export const customerDeposits = pgTable("customer_deposits", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerName: text("customer_name").notNull().default(""),
  projectName: text("project_name").notNull().default(""),
  normalizedKey: text("normalized_key").generatedAlwaysAs(sql`lower(trim(regexp_replace(customer_name, '\\s+', ' ', 'g')) || '||' || trim(regexp_replace(project_name, '\\s+', ' ', 'g')))`),
  staffName: text("staff_name").notNull().default(""),
  staffId: uuid("staff_id").references(() => employees.id),
  amount: numeric("amount", { mode: "number" }).notNull().default(0),
  refundedAmount: numeric("refunded_amount", { mode: "number" }).notNull().default(0),
  depositDate: date("deposit_date").notNull().defaultNow(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("customer_deposits_amount_nonnegative", sql`${table.amount} >= 0`),
  check("customer_deposits_refunded_nonnegative", sql`${table.refundedAmount} >= 0`),
  check("customer_deposits_refunded_not_over_amount", sql`${table.refundedAmount} <= ${table.amount}`),
  index("customer_deposits_normalized_key_idx").on(table.normalizedKey),
  index("customer_deposits_staff_id_idx").on(table.staffId),
]);

export const depositAllocations = pgTable("deposit_allocations", {
  id: uuid("id").defaultRandom().primaryKey(),
  depositId: uuid("deposit_id").notNull().references(() => customerDeposits.id),
  salesRecordId: uuid("sales_record_id").notNull().references(() => salesRecords.id),
  appliedAmount: numeric("applied_amount", { mode: "number" }).notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("deposit_allocations_applied_nonnegative", sql`${table.appliedAmount} >= 0`),
  unique("deposit_allocations_deposit_record_unique").on(table.depositId, table.salesRecordId),
  index("deposit_allocations_sales_record_id_idx").on(table.salesRecordId),
]);
