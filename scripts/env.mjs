// Minimal .env loader: no dependency, reads .env.local then .env, and never
// overrides a variable that is already set (so Vercel's environment wins).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export function loadEnv(root = process.cwd()) {
  for (const name of [".env.local", ".env"]) {
    const file = resolve(root, name);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

export function connectionConfig() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and fill it in, or export DATABASE_URL.",
    );
    process.exit(1);
  }
  const match = /[?&]sslmode=([^&]+)/.exec(url);
  const mode = match ? decodeURIComponent(match[1]) : null;
  const required = mode === "require" || mode === "verify-ca" || mode === "verify-full";
  return {
    connectionString: url.replace(/([?&])(sslmode|ssl)=[^&]*/g, "").replace(/[?&]+$/, ""),
    ssl: required ? { rejectUnauthorized: false } : undefined,
  };
}
