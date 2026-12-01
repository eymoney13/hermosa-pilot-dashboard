import { neon } from "@neondatabase/serverless";
import { parseForecastRequest } from "@/lib/forecastRequest";
import { FORECAST_REQUESTS_SCHEMA } from "@/lib/forecastRequestSchema";
import { loadOutlookStationSites, outlooksEnabled } from "@/lib/outlooks/load";

/** Requests allowed per email per day. One per beach, so this only stops scripted spam. */
const DAILY_LIMIT = 30;

/**
 * "Request a forecast at this beach" from a Water Quality Outlook page.
 * Same safeguards as /api/beach-requests: same-origin only, bounded body,
 * honeypot, per-email daily limit. One request per email per station.
 */
export async function POST(request: Request) {
  if (!outlooksEnabled()) return Response.json({ error: "Not found." }, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin !== new URL(request.url).origin) return Response.json({ error: "Please submit from the Neptune website." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "Invalid request." }, { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: "Enter your email." }, { status: 400 });
  let raw = "";
  let size = 0;
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4000) { await reader.cancel(); return Response.json({ error: "Invalid request." }, { status: 413 }); }
    raw += decoder.decode(value, { stream: true });
  }
  raw += decoder.decode();
  let body;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  const parsed = parseForecastRequest(body);
  if (!parsed) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  if (body.website) return Response.json({ ok: true });

  let sites: Map<string, string>;
  try { sites = await loadOutlookStationSites(); } catch { sites = new Map(); }
  const siteId = sites.get(parsed.stationCode);
  if (!siteId) return Response.json({ error: "This beach can't be requested." }, { status: 400 });
  if (!process.env.DATABASE_URL) return Response.json({ error: "Requests are temporarily unavailable. Please try again later." }, { status: 503 });

  const sql = neon(process.env.DATABASE_URL);
  const save = async () => {
    const existing = await sql`SELECT 1 FROM forecast_requests WHERE email = ${parsed.email} AND station_code = ${parsed.stationCode}`;
    if (existing.length) return Response.json({ ok: true, alreadyRequested: true });
    const rows = await sql`
      INSERT INTO forecast_requests (email, station_code, site_id)
      SELECT ${parsed.email}, ${parsed.stationCode}, ${siteId}
      WHERE (SELECT count(*) FROM forecast_requests WHERE email = ${parsed.email} AND created_at > now() - interval '1 day') < ${DAILY_LIMIT}
      ON CONFLICT (email, station_code) DO NOTHING
      RETURNING id
    `;
    if (!rows.length) return Response.json({ error: "You’ve sent a lot of requests today. Please try again tomorrow." }, { status: 429 });
    return Response.json({ ok: true, alreadyRequested: false });
  };
  try {
    try {
      return await save();
    } catch (err) {
      // 42P01: the table doesn't exist on this database branch yet. Create it and retry once.
      if ((err as { code?: string })?.code !== "42P01") throw err;
      for (const statement of FORECAST_REQUESTS_SCHEMA) await sql.query(statement);
      return await save();
    }
  } catch (err) {
    const e = err as { code?: string; message?: string };
    // Code and message only: never the submitted email.
    console.error(`[forecast-requests] Could not save request: ${e?.code ?? "no code"} ${e?.message ?? ""}`);
    return Response.json({ error: "We couldn’t save your request. Please try again." }, { status: 503 });
  }
}
