// The same Django-compatible pbkdf2_sha256 hash as src/lib/password.ts, for the
// seed scripts, which run outside the Next.js build.
import { pbkdf2Sync, randomBytes } from "node:crypto";

const ALGORITHM = "pbkdf2_sha256";
const DEFAULT_ITERATIONS = 600000;
const SALT_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function makePassword(password, iterations = DEFAULT_ITERATIONS) {
  const bytes = randomBytes(22);
  let salt = "";
  for (let i = 0; i < 22; i += 1) salt += SALT_ALPHABET[bytes[i] % SALT_ALPHABET.length];
  const hash = pbkdf2Sync(Buffer.from(password, "utf8"), Buffer.from(salt, "utf8"), iterations, 32, "sha256").toString("base64");
  return `${ALGORITHM}$${iterations}$${salt}$${hash}`;
}
