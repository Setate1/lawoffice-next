import { pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";

// Django's pbkdf2_sha256 format, kept on purpose: a database created by the
// ASP.NET Core build signs in here, and the other way round. The stored value
// is pbkdf2_sha256$iterations$salt$hash.
const ALGORITHM = "pbkdf2_sha256";
const DEFAULT_ITERATIONS = 600_000;
const SALT_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** Django's salt alphabet: letters and digits only. */
export function randomToken(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) out += SALT_ALPHABET[bytes[i] % SALT_ALPHABET.length];
  return out;
}

function derive(password: string, salt: string, iterations: number): string {
  return pbkdf2Sync(
    Buffer.from(password, "utf8"),
    Buffer.from(salt, "utf8"),
    iterations,
    32,
    "sha256",
  ).toString("base64");
}

export function makePassword(password: string, iterations = DEFAULT_ITERATIONS): string {
  const salt = randomToken(22);
  return `${ALGORITHM}$${iterations}$${salt}$${derive(password, salt, iterations)}`;
}

export function checkPassword(password: string, encoded: string | null | undefined): boolean {
  if (!encoded) return false;
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== ALGORITHM) return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations <= 0) return false;
  const computed = derive(password, parts[2], iterations);
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(parts[3], "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
