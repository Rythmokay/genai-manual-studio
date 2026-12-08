import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { DEFAULT_USER, ensureDatabaseReady } from "@/db";
import { loginAttempts, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/features/auth/server/password";

export interface SafeUser {
  id: string;
  loginId: string;
  displayName: string;
  role: "operator" | "admin";
  createdAt: number;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

export const DEMO_CREDENTIALS = {
  loginId: DEFAULT_USER.loginId,
  password: DEFAULT_USER.password,
  displayName: DEFAULT_USER.displayName,
} as const;

export type AuthOutcome =
  | { ok: true; user: SafeUser }
  | { ok: false; code: "INVALID_CREDENTIALS" | "LOCKED_OUT"; message: string };

/** Authenticates a user against Drizzle ORM database with brute-force lockout protection. */
export async function authenticateUser(
  loginId: string,
  password: string
): Promise<AuthOutcome> {
  const db = await ensureDatabaseReady();
  const key = loginId.trim().toLowerCase();
  const now = Date.now();

  const attemptRows = await db
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.loginId, key))
    .limit(1);
  const state = attemptRows[0];

  if (state && state.lockedUntil > now) {
    const waitSecs = Math.ceil((state.lockedUntil - now) / 1000);
    return {
      ok: false,
      code: "LOCKED_OUT",
      message: `Too many failed attempts. Try again in ${waitSecs}s.`,
    };
  }

  const userRows = await db
    .select()
    .from(users)
    .where(eq(users.loginId, key))
    .limit(1);
  const user = userRows[0];

  // Equalize timing when user does not exist
  const dummyHash = `${"0".repeat(32)}:${"0".repeat(128)}`;
  const valid = user
    ? verifyPassword(password, user.passwordHash)
    : verifyPassword(password, dummyHash);

  if (!user || !valid) {
    const nextFailures = (state?.failures ?? 0) + 1;
    const lockedUntil = nextFailures >= MAX_ATTEMPTS ? now + LOCKOUT_MS : 0;

    await db
      .insert(loginAttempts)
      .values({ loginId: key, failures: nextFailures, lockedUntil })
      .onConflictDoUpdate({
        target: loginAttempts.loginId,
        set: { failures: nextFailures, lockedUntil },
      });

    return {
      ok: false,
      code: "INVALID_CREDENTIALS",
      message: "Invalid Login ID or password.",
    };
  }

  if (state) {
    await db.delete(loginAttempts).where(eq(loginAttempts.loginId, key));
  }

  return {
    ok: true,
    user: {
      id: user.id,
      loginId: user.loginId,
      displayName: user.displayName,
      role: user.role,
      createdAt: user.createdAt,
    },
  };
}

export type RegisterOutcome =
  | { ok: true; user: SafeUser }
  | { ok: false; message: string };

/** Registers a new Login ID with scrypt-hashed password inside Drizzle ORM. */
export async function registerUser(
  loginId: string,
  displayName: string,
  password: string
): Promise<RegisterOutcome> {
  const db = await ensureDatabaseReady();
  const key = loginId.trim().toLowerCase();

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.loginId, key))
    .limit(1);

  if (existing.length > 0) {
    return { ok: false, message: "This Login ID is already registered." };
  }

  const now = Date.now();
  const id = `usr-${randomUUID()}`;
  const cleanDisplayName = displayName.trim();

  await db.insert(users).values({
    id,
    loginId: key,
    displayName: cleanDisplayName,
    role: "operator",
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  });

  return {
    ok: true,
    user: {
      id,
      loginId: key,
      displayName: cleanDisplayName,
      role: "operator",
      createdAt: now,
    },
  };
}
