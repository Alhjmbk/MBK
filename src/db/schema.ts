import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const residents = pgTable(
  "residents",
  {
    id: serial("id").primaryKey(),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 40 }).notNull(),
    email: varchar("email", { length: 160 }).notNull(),
    location: varchar("location", { length: 160 }).notNull(),
    houseNo: varchar("house_no", { length: 80 }).notNull().default(""),
    passwordHash: varchar("password_hash", { length: 240 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("PENDING"), // PENDING | APPROVED | REJECTED
    approvalEmailKey: uuid("approval_email_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("residents_email_uidx").on(table.email)],
);

export const adminMembers = pgTable("admin_members", {
  id: serial("id").primaryKey(),
  emailKey: text("email_key").notNull().unique(),
  email: text("email"),
  label: text("label").notNull(),
  role: text("role", { enum: ["super_admin", "admin"] }).notNull(),
});

export const adminSessions = pgTable("admin_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  memberId: integer("member_id").notNull().references(() => adminMembers.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [index("admin_sessions_expires_at_idx").on(table.expiresAt)]);

export const bookings = pgTable(
  "bookings",
  {
    id: serial("id").primaryKey(),
    residentId: serial("resident_id"),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    email: varchar("email", { length: 160 }).notNull().default(""),
    phone: varchar("phone", { length: 40 }).notNull().default(""),
    address: varchar("address", { length: 240 }).notNull(),
    houseNo: varchar("house_no", { length: 80 }).notNull().default(""),
    court: varchar("court", { length: 40 }).notNull(),
    date: varchar("date", { length: 10 }).notNull(),
    slot: varchar("slot", { length: 40 }).notNull(),
    verified: boolean("verified").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("bookings_court_date_slot_uidx").on(
      table.court,
      table.date,
      table.slot,
    ),
  ],
);

export const emailNotifications = pgTable("email_notifications", {
  id: serial("id").primaryKey(),
  recipientEmail: varchar("recipient_email", { length: 160 }).notNull(),
  recipientName: varchar("recipient_name", { length: 120 }).notNull(),
  subject: varchar("subject", { length: 200 }).notNull(),
  body: text("body").notNull(),
  type: varchar("type", { length: 40 }).notNull().default("REGISTRATION"),
  deliveryStatus: varchar("delivery_status", { length: 120 })
    .notNull()
    .default("SENT"),
  previewUrl: text("preview_url").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const emailSettings = pgTable("email_settings", {
  id: serial("id").primaryKey(),
  provider: varchar("provider", { length: 40 }).notNull().default("smtp"), // smtp | resend
  smtpHost: varchar("smtp_host", { length: 160 })
    .notNull()
    .default("smtp.gmail.com"),
  smtpPort: varchar("smtp_port", { length: 10 }).notNull().default("465"),
  smtpUser: varchar("smtp_user", { length: 160 }).notNull().default(""),
  smtpPass: varchar("smtp_pass", { length: 240 }).notNull().default(""),
  fromEmail: varchar("from_email", { length: 160 }).notNull().default(""),
  fromName: varchar("from_name", { length: 120 })
    .notNull()
    .default("JBN Padel Court"),
  resendApiKey: varchar("resend_api_key", { length: 240 }).notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type ResidentRow = typeof residents.$inferSelect;
export type BookingRow = typeof bookings.$inferSelect;
export type EmailNotificationRow = typeof emailNotifications.$inferSelect;
export type EmailSettingsRow = typeof emailSettings.$inferSelect;
