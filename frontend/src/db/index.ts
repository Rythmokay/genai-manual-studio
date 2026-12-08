import { createClient, type Client } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "@/db/schema";
import { hashPassword } from "@/features/auth/server/password";

export const DEFAULT_USER = {
  id: "usr-demo-01",
  loginId: "rythmjagga@gmail.com",
  password: process.env.DEFAULT_ADMIN_PASSWORD ?? "kira@511",
  displayName: "Rythm Jagga",
  role: "admin" as const,
};

function resolveDatabaseUrl(): string {
  const configured = process.env.DATABASE_URL?.trim();
  if (configured) return configured;
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    return "file:/tmp/genai.db";
  }
  return "file:./local.db";
}

const globalForDb = globalThis as unknown as {
  __genaiLibsql?: Client;
  __genaiDb?: LibSQLDatabase<typeof schema>;
  __genaiDbReady?: Promise<void>;
};

export function getLibsqlClient(): Client {
  if (!globalForDb.__genaiLibsql) {
    globalForDb.__genaiLibsql = createClient({
      url: resolveDatabaseUrl(),
      authToken: process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
    });
  }
  return globalForDb.__genaiLibsql;
}

export function getDb(): LibSQLDatabase<typeof schema> {
  if (!globalForDb.__genaiDb) {
    globalForDb.__genaiDb = drizzle(getLibsqlClient(), { schema });
  }
  return globalForDb.__genaiDb;
}

/**
 * Ensures schema tables exist and default user is seeded idempotently.
 * Safe for local SQLite development, Vitest, and serverless cold starts.
 */
export async function ensureDatabaseReady(): Promise<LibSQLDatabase<typeof schema>> {
  const db = getDb();
  if (!globalForDb.__genaiDbReady) {
    globalForDb.__genaiDbReady = (async () => {
      const client = getLibsqlClient();
      await client.executeMultiple(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          login_id TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'operator',
          password_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS login_attempts (
          login_id TEXT PRIMARY KEY,
          failures INTEGER NOT NULL DEFAULT 0,
          locked_until INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS manuals (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_name TEXT NOT NULL,
          brand_name TEXT NOT NULL,
          layout TEXT NOT NULL,
          current_version INTEGER NOT NULL DEFAULT 1,
          data_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS manual_revisions (
          id TEXT PRIMARY KEY,
          manual_id TEXT NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
          version INTEGER NOT NULL,
          source TEXT NOT NULL,
          summary TEXT NOT NULL,
          changed_fields_json TEXT NOT NULL,
          snapshot_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          manual_id TEXT REFERENCES manuals(id) ON DELETE CASCADE,
          owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          meta TEXT,
          applied_version INTEGER,
          created_at INTEGER NOT NULL
        );
      `);

      const existing = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.loginId, DEFAULT_USER.loginId.toLowerCase()))
        .limit(1);

      if (existing.length === 0) {
        const now = Date.now();
        await db.insert(schema.users).values({
          id: DEFAULT_USER.id,
          loginId: DEFAULT_USER.loginId.toLowerCase(),
          displayName: DEFAULT_USER.displayName,
          role: DEFAULT_USER.role,
          passwordHash: hashPassword(DEFAULT_USER.password),
          createdAt: now,
          updatedAt: now,
        });
      }
    })();
  }

  await globalForDb.__genaiDbReady;
  return db;
}

/** Resets cached DB singleton (used in isolated tests). */
export function resetDbForTests(): void {
  globalForDb.__genaiDbReady = undefined;
  globalForDb.__genaiDb = undefined;
  globalForDb.__genaiLibsql?.close();
  globalForDb.__genaiLibsql = undefined;
}
