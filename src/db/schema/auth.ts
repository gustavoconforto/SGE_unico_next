import { relations } from "drizzle-orm";
import { pgTable, text, timestamp, boolean, index, integer, bigint } from "drizzle-orm/pg-core";
import { employeesEmployee, studentsGuardian, studentsStudent } from "./app";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  username: text("username").unique(),
  displayUsername: text("display_username"),
  role: text("role"),
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires"),
  // The employee this login belongs to (null for logins made by create-admin); deleting the employee deletes it
  employeeId: bigint("employee_id", { mode: "number" })
    .unique()
    .references(() => employeesEmployee.id, { onDelete: "cascade" }),
  // The guardian this portal login belongs to (src/app/(portal)); deleting the guardian deletes it
  guardianId: bigint("guardian_id", { mode: "number" })
    .unique()
    .references(() => studentsGuardian.id, { onDelete: "cascade" }),
  // The student this portal login belongs to (src/app/portal); deleting the student deletes it
  studentId: bigint("student_id", { mode: "number" })
    .unique()
    .references(() => studentsStudent.id, { onDelete: "cascade" }),
  // Set when an admin picks the password; the proxy holds the user on /account/password until they change it
  mustChangePassword: boolean("must_change_password").default(false).notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    impersonatedBy: text("impersonated_by"),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

// Not Better Auth's: a browser's Web Push subscription for a portal login (src/lib/push.ts); one row per device
export const portalPushsubscription = pgTable(
  "portal_pushsubscription",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
  },
  (table) => [index("portal_pushsubscription_user_id").on(table.userId)],
);

// Not Better Auth's: one row per staff permission check, granted or denied (src/lib/access-log.ts)
export const auditAccesslog = pgTable(
  "audit_accesslog",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    // Username at check time: survives the login being deleted (user_id goes null)
    username: text("username"),
    url: text("url").notNull(),
    permission: text("permission").notNull(),
    granted: boolean("granted").notNull(),
    ipAddress: text("ip_address"),
  },
  (table) => [
    index("audit_accesslog_user_id_created_at").on(table.userId, table.createdAt),
    index("audit_accesslog_created_at").on(table.createdAt),
  ],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));
