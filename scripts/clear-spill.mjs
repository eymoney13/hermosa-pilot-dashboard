// Manually ends a sewage spill notice: the safety valve for a closure no
// reopening article ever reports, or a report that was placed wrongly.
//
//   node scripts/clear-spill.mjs --list            show stored spill reports
//   node scripts/clear-spill.mjs <article url>     clear every place that report named
//
// Clearing inserts a 'reopen' row naming the same places, dated now, so the
// next page load treats those places as reopened (lib/spills.ts activeSpills).
// A later spill article for the same place turns the notice back on.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const env = readFileSync(join(root, ".env.local"), "utf8");
  const line = env.split("\n").find((l) => l.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL not set and not found in .env.local");
  return line.slice("DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
}

const sql = neon(databaseUrl());
const arg = process.argv[2];

if (!arg || arg === "--list") {
  const rows = await sql`SELECT kind, published, places, title, url FROM spill_reports ORDER BY COALESCE(published, first_seen) DESC LIMIT 50`;
  for (const r of rows) {
    console.log(`${r.kind.padEnd(6)} ${r.published ? new Date(r.published).toISOString().slice(0, 10) : "  (no date) "} ${JSON.stringify(r.places)}\n       ${r.title}\n       ${r.url}`);
  }
  if (!arg) console.log("\nUsage: node scripts/clear-spill.mjs <article url>");
  process.exit(0);
}

const [report] = await sql`SELECT title, places FROM spill_reports WHERE url = ${arg} AND kind = 'spill'`;
if (!report) {
  console.error("No stored spill report with that url. Run with --list to see them.");
  process.exit(1);
}
const url = `manual-clear:${new Date().toISOString()}:${arg}`;
await sql`INSERT INTO spill_reports (url, title, source, published, kind, places)
          VALUES (${url}, ${`Cleared by hand: ${report.title}`}, 'manual', now(), 'reopen', ${JSON.stringify(report.places)}::jsonb)`;
console.log(`Cleared ${JSON.stringify(report.places)} (${report.title})`);
