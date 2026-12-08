import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

const KEY_LENGTH = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

/**
 * Hashes a plaintext password using `scrypt` with a unique 16-byte random salt.
 * Stored format: `<hex-salt>:<hex-derived-key>`.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, KEY_LENGTH, SCRYPT_PARAMS).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt` hash using constant-time comparison
 * to prevent timing side-channel attacks.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) {
    return false;
  }
  const [salt, keyHex] = parts;
  if (
    !salt ||
    !keyHex ||
    salt.length < 32 ||
    keyHex.length !== KEY_LENGTH * 2 ||
    !/^[0-9a-f]+$/i.test(salt) ||
    !/^[0-9a-f]+$/i.test(keyHex)
  ) {
    return false;
  }

  try {
    const expected = Buffer.from(keyHex, "hex");
    if (expected.length !== KEY_LENGTH) {
      return false;
    }
    const actual = scryptSync(password, salt, KEY_LENGTH, SCRYPT_PARAMS);
    if (actual.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
