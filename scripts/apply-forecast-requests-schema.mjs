// Applies scripts/forecast-requests-schema.sql to a Neon database, then prints
// request counts per station.
//
//   node scripts/apply-forecast-requests-schema.mjs .env.development.local   # local dev database
//   node scripts/apply-forecast-requests-schema.mjs .env.local               # the database .env.local points at
//
// The env file is required, so the target database is always a deliberate
// choice. Idempotent: the schema is all CREATE ... IF NOT EXISTS.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const here = dirname(fileURLToPath(import.meta.url));
const envFile = process.argv[2];
if (!envFile) {
  console.error("Usage: node scripts/apply-forecast-requests-schema.mjs <env file with DATABASE_URL>");
  process.exit(1);
}
const line = readFileSync(join(here, "..", envFile), "utf8").split("\n").find((l) => l.startsWith("DATABASE_URL="));
if (!line) throw new Error(`DATABASE_URL not found in ${envFile}`);
const sql = neon(line.slice("DATABASE_URL=".length).trim().replace(/^["']|["']$/g, ""));

const statements = readFileSync(join(here, "forecast-requests-schema.sql"), "utf8")
  .split(";")
  .map((s) => s.replace(/--[^\n]*\n/g, "").trim())
  .filter(Boolean);
for (const statement of statements) {
  await sql.query(statement);
  console.log("ok:", statement.replace(/\s+/g, " ").slice(0, 70));
}

const counts = await sql`SELECT station_code, site_id, count(*)::int AS requests FROM forecast_requests GROUP BY station_code, site_id ORDER BY requests DESC, station_code`;
console.log(`\nforecast_requests: ${counts.reduce((t, r) => t + r.requests, 0)} requests across ${counts.length} stations`);
for (const r of counts) console.log(`  ${r.requests}\t${r.station_code}\t${r.site_id}`);
