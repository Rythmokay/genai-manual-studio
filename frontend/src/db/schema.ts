import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  loginId: text("login_id").notNull().unique(),
  displayName: text("display_name").notNull(),
  role: text("role", { enum: ["operator", "admin"] })
    .notNull()
    .default("operator"),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const loginAttempts = sqliteTable("login_attempts", {
  loginId: text("login_id").primaryKey(),
  failures: integer("failures").notNull().default(0),
  lockedUntil: integer("locked_until").notNull().default(0),
});

export const manuals = sqliteTable("manuals", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  productName: text("product_name").notNull(),
  brandName: text("brand_name").notNull(),
  layout: text("layout").notNull(),
  currentVersion: integer("current_version").notNull().default(1),
  dataJson: text("data_json").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const manualRevisions = sqliteTable("manual_revisions", {
  id: text("id").primaryKey(),
  manualId: text("manual_id")
    .notNull()
    .references(() => manuals.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  source: text("source").notNull(),
  summary: text("summary").notNull(),
  changedFieldsJson: text("changed_fields_json").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const chatMessages = sqliteTable("chat_messages", {
  id: text("id").primaryKey(),
  manualId: text("manual_id").references(() => manuals.id, { onDelete: "cascade" }),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  content: text("content").notNull(),
  meta: text("meta"),
  appliedVersion: integer("applied_version"),
  createdAt: integer("created_at").notNull(),
});

export type DbUser = typeof users.$inferSelect;
export type DbManual = typeof manuals.$inferSelect;
export type DbManualRevision = typeof manualRevisions.$inferSelect;
