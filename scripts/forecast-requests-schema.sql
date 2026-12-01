-- "Request a forecast at this beach" on Water Quality Outlook pages.
-- One row per email per station: a repeat request from the same address is
-- not counted twice, so request counts per beach stay honest.
CREATE TABLE IF NOT EXISTS forecast_requests (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL CHECK (length(email) <= 254),
  station_code TEXT NOT NULL CHECK (length(station_code) BETWEEN 1 AND 64),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (email, station_code)
);
CREATE INDEX IF NOT EXISTS forecast_requests_station_idx ON forecast_requests (station_code);
CREATE INDEX IF NOT EXISTS forecast_requests_email_created_idx ON forecast_requests (email, created_at);
