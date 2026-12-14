// Creates the one owner account and the five reusable deadline rules, exactly
// what a fresh office gets from `dotnet run -- initdb` in the .NET build.
// Nothing else: no clients, cases, hearings, documents or audit rows.
//
// The owner's password comes from the environment, never from this file:
//   SEED_OWNER_USERNAME (default "setate")
//   SEED_OWNER_FULL_NAME (default the username)
//   SEED_OWNER_PASSWORD (required)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

import { connectionConfig, loadEnv } from "./env.mjs";
import { makePassword } from "./password.mjs";

loadEnv();

const username = process.env.SEED_OWNER_USERNAME || "setate";
const fullName = process.env.SEED_OWNER_FULL_NAME || username;
const password = process.env.SEED_OWNER_PASSWORD;

if (!password) {
  console.error(
    "SEED_OWNER_PASSWORD is not set. Export it (or put it in .env.local) and run again.\n" +
      "Use the password the office already uses, or choose a new one: the seed only runs once.",
  );
  process.exit(1);
}

const data = JSON.parse(readFileSync(resolve(process.cwd(), "db/seed-data.json"), "utf8"));
const client = new Client(connectionConfig());

try {
  await client.connect();

  const existing = await client.query("SELECT COUNT(*)::int AS n FROM users");
  if (existing.rows[0].n > 0) {
    console.log(`Users already exist (${existing.rows[0].n}); no owner created.`);
  } else {
    await client.query(
      `INSERT INTO users (username, full_name, role, password_hash)
       VALUES ($1, $2, 'owner', $3)`,
      [username, fullName, makePassword(password)],
    );
    console.log(`Owner account created: ${username}`);
  }

  for (const rule of data.rules) {
    await client.query(
      `INSERT INTO deadline_rules (code, description, trigger_type, days, unit)
       VALUES ($1, $2, $3::clock_event, $4, $5::rule_unit)
       ON CONFLICT (code) DO NOTHING`,
      [rule.code, rule.description, rule.trigger, rule.days, rule.unit],
    );
  }
  const rules = await client.query("SELECT COUNT(*)::int AS n FROM deadline_rules");
  console.log(`Deadline rules in force: ${rules.rows[0].n}`);
  console.log("Fresh office ready: no clients, cases, hearings, documents or audit rows.");
} catch (error) {
  console.error("Seed failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
