/**
 * The forecast_requests schema, as statements the API can run itself.
 *
 * Vercel's Neon integration gives Preview deployments their own database
 * branch, copied from the parent when the branch was first deployed. A table
 * added to the parent afterwards is missing there, so the route creates it on
 * first use (all IF NOT EXISTS, safe to repeat). Must match
 * scripts/forecast-requests-schema.sql; a test checks they agree.
 */
export const FORECAST_REQUESTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS forecast_requests (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL CHECK (length(email) <= 254),
  station_code TEXT NOT NULL CHECK (length(station_code) BETWEEN 1 AND 64),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (email, station_code)
)`,
  `CREATE INDEX IF NOT EXISTS forecast_requests_station_idx ON forecast_requests (station_code)`,
  `CREATE INDEX IF NOT EXISTS forecast_requests_email_created_idx ON forecast_requests (email, created_at)`,
];
