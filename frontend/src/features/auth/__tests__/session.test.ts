import { beforeEach, describe, expect, it } from "vitest";
import { resetDbForTests } from "@/db";
import {
  createSessionToken,
  SESSION_TTL_SECONDS,
  verifySessionToken,
} from "@/features/auth/server/session";
import {
  authenticateUser,
  DEMO_CREDENTIALS,
  registerUser,
} from "@/features/auth/server/user-store";

describe("HMAC session tokens and Drizzle ORM user store", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = ":memory:";
    resetDbForTests();
  });

  it("mints, verifies, and rejects tampered or expired tokens", () => {
    const now = 1_700_000_000;
    const token = createSessionToken(
      {
        sub: "usr-1",
        loginId: "rythmjagga@gmail.com",
        displayName: "Rythm Jagga",
        role: "admin",
      },
      now
    );

    const verified = verifySessionToken(token, now + 60);
    expect(verified?.loginId).toBe("rythmjagga@gmail.com");

    const [payload] = token.split(".");
    expect(verifySessionToken(`${payload}.tampered`, now + 60)).toBeNull();
    expect(verifySessionToken(token, now + SESSION_TTL_SECONDS + 1)).toBeNull();
  });

  it("authenticates configured user and enforces lockout after 5 failures", async () => {
    const ok = await authenticateUser(DEMO_CREDENTIALS.loginId, DEMO_CREDENTIALS.password);
    expect(ok.ok).toBe(true);

    const reg = await registerUser("qa.tester@example.com", "QA Tester", "kira@511");
    expect(reg.ok).toBe(true);

    for (let i = 0; i < 5; i += 1) {
      const fail = await authenticateUser("qa.tester@example.com", "wrong@123");
      expect(fail.ok).toBe(false);
    }

    const locked = await authenticateUser("qa.tester@example.com", "kira@511");
    expect(locked.ok).toBe(false);
    if (!locked.ok) {
      expect(locked.code).toBe("LOCKED_OUT");
    }
  });
});
