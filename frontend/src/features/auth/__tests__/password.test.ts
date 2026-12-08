import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/features/auth/server/password";

describe("scrypt password hashing", () => {
  it("generates distinct per-password salts and verifies matches", () => {
    const first = hashPassword("GenAI#Pro2026!");
    const second = hashPassword("GenAI#Pro2026!");

    expect(first).not.toEqual(second);
    expect(verifyPassword("GenAI#Pro2026!", first)).toBe(true);
    expect(verifyPassword("WrongPassword!1", first)).toBe(false);
  });

  it("safely rejects malformed stored hashes", () => {
    expect(verifyPassword("GenAI#Pro2026!", "corrupted")).toBe(false);
    expect(verifyPassword("GenAI#Pro2026!", "abc:zz")).toBe(false);
  });
});
