import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "@/features/auth/schemas/auth.schema";

describe("auth schemas", () => {
  it("accepts email Login ID and password", () => {
    const res = loginSchema.safeParse({
      loginId: "rythmjagga@gmail.com",
      password: "kira@511",
    });
    expect(res.success).toBe(true);
  });

  it("rejects malformed Login ID containing spaces or unsafe characters", () => {
    const res = loginSchema.safeParse({
      loginId: "bad user!",
      password: "kira@511",
    });
    expect(res.success).toBe(false);
  });

  it("enforces password complexity and matching confirmation on registration", () => {
    const weak = registerSchema.safeParse({
      loginId: "rythmjagga@gmail.com",
      displayName: "Rythm Jagga",
      password: "password",
      confirmPassword: "password",
    });
    expect(weak.success).toBe(false);

    const mismatch = registerSchema.safeParse({
      loginId: "rythmjagga@gmail.com",
      displayName: "Rythm Jagga",
      password: "kira@511",
      confirmPassword: "kira@512",
    });
    expect(mismatch.success).toBe(false);

    const valid = registerSchema.safeParse({
      loginId: "rythmjagga@gmail.com",
      displayName: "Rythm Jagga",
      password: "kira@511",
      confirmPassword: "kira@511",
    });
    expect(valid.success).toBe(true);
  });
});
