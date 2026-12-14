import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Dates and timestamps come back as the strings Postgres stored, not as JS
// Date objects: the office works in one wall-clock time (Cairo) and a Date
// would silently shift it. "2026-12-16" and "2026-12-16 09:30:00" are what
// every formatter below expects.
types.setTypeParser(1082, (v) => v); // date
types.setTypeParser(1114, (v) => v); // timestamp without time zone
types.setTypeParser(20, (v) => Number(v)); // int8 -> number (counts, audit ids)

let pool: Pool | null = null;

function buildPool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Point it at your Postgres database, for example " +
        "postgresql://user:password@host/dbname?sslmode=require",
    );
  }
  return new Pool({
    connectionString: stripSslParams(url),
    ssl: sslFromUrl(url),
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
  });
}

/**
 * Hosted Postgres (Neon, Supabase, Vercel) requires TLS and says so with
 * `?sslmode=require`. A local socket URL has no host at all, so this reads the
 * query string directly instead of parsing the whole URL.
 */
function sslFromUrl(url: string): { rejectUnauthorized: boolean } | undefined {
  const match = /[?&]sslmode=([^&]+)/.exec(url);
  const mode = match ? decodeURIComponent(match[1]) : null;
  const sslFlag = /[?&]ssl=(true|1)/.test(url);
  const required = mode === "require" || mode === "verify-ca" || mode === "verify-full" || sslFlag;
  return required ? { rejectUnauthorized: false } : undefined;
}

function stripSslParams(url: string): string {
  return url.replace(/([?&])(sslmode|ssl)=[^&]*/g, "").replace(/[?&]+$/, "");
}

export function getPool(): Pool {
  if (!pool) pool = buildPool();
  return pool;
}

/** Read: every row of a statement. */
export async function q<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await getPool().query<T>(sql, params);
  return result.rows;
}

/** Read: the first row, or null. */
export async function one<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/** Read: one value from one row. */
export async function scalar<T = unknown>(sql: string, params: unknown[] = []): Promise<T | null> {
  const row = await one<Record<string, T>>(sql, params);
  if (!row) return null;
  const values = Object.values(row);
  return values.length > 0 ? values[0] : null;
}

/** Write: how many rows changed. */
export async function exec(sql: string, params: unknown[] = []): Promise<number> {
  const result = await getPool().query(sql, params);
  return result.rowCount ?? 0;
}

/** Write: INSERT ... RETURNING id, returns the new id. */
export async function insert(sql: string, params: unknown[] = []): Promise<number> {
  const row = await one<{ id: number }>(sql, params);
  if (!row) throw new Error("insert returned no id");
  return Number(row.id);
}

/**
 * One connection, one transaction: commit on return, roll back on throw.
 * The callback gets the client, so it can run several statements and the
 * locking reads (`FOR UPDATE`) the conflict check depends on.
 */
export async function tx<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The connection is already broken; the pool discards it.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Postgres error codes this app reacts to. */
export const PG_ERROR = {
  uniqueViolation: "23505",
  deadlock: "40P01",
  serializationFailure: "40001",
  lockNotAvailable: "55P03",
} as const;

export function pgErrorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}
