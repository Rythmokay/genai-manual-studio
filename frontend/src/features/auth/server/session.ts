import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import {
  sessionPayloadSchema,
  type SessionPayload,
} from "@/features/auth/schemas/auth.schema";

export const SESSION_COOKIE_NAME = "genai_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

/**
 * Ephemeral fallback secret for local development/testing if AUTH_SECRET is unset.
 * In production, AUTH_SECRET must be provided (>= 32 chars).
 */
const globalForAuth = globalThis as unknown as { __genaiEphemeralSecret?: string };

function getAuthSecret(): string {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (!globalForAuth.__genaiEphemeralSecret) {
    globalForAuth.__genaiEphemeralSecret = randomBytes(32).toString("hex");
  }
  return globalForAuth.__genaiEphemeralSecret;
}

function signSegment(encodedPayload: string): string {
  return createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");
}

/** Creates an HMAC-SHA256 signed session token containing validated claims and expiry. */
export function createSessionToken(
  claims: Omit<SessionPayload, "iat" | "exp">,
  nowSeconds = Math.floor(Date.now() / 1000)
): string {
  const payload: SessionPayload = {
    ...claims,
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signSegment(encoded);
  return `${encoded}.${signature}`;
}

/** Verifies token signature (constant-time), schema integrity, and expiration. */
export function verifySessionToken(
  token: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000)
): SessionPayload | null {
  if (!token) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return null;
  }

  const expectedSig = signSegment(encoded);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const raw = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const parsed = sessionPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return null;
    }
    if (parsed.data.exp <= nowSeconds) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/** Reads and verifies the current session cookie inside Server Components or Route Handlers. */
export async function getServerSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

/** Sets a secure HttpOnly, SameSite=Lax session cookie on the response. */
export async function setSessionCookie(
  claims: Omit<SessionPayload, "iat" | "exp">
): Promise<SessionPayload> {
  const token = createSessionToken(claims);
  const verified = verifySessionToken(token);
  if (!verified) {
    throw new Error("Failed to verify newly minted session token.");
  }
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return verified;
}

/** Clears the session cookie. */
export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}
