// Applies db/schema.sql to the database in DATABASE_URL.
// WARNING: schema.sql drops and rebuilds every application table.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

import { connectionConfig, loadEnv } from "./env.mjs";

loadEnv();
const sql = readFileSync(resolve(process.cwd(), "db/schema.sql"), "utf8");
const client = new Client(connectionConfig());

try {
  await client.connect();
  await client.query(sql);
  const tables = await client.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
  );
  const views = await client.query(
    `SELECT table_name FROM information_schema.views WHERE table_schema = 'public' ORDER BY table_name`,
  );
  console.log("Schema applied.");
  console.log("Tables:", tables.rows.map((row) => row.table_name).join(", "));
  console.log("Views:", views.rows.map((row) => row.table_name).join(", "));
} catch (error) {
  console.error("Schema failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
