-- Sewage spill and reopening reports read out of the news feed (lib/spills.ts).
-- Kept so a closure outlives the article in the feed: Google Alerts only holds
-- recent items, and a closure lasts until two clean samples, often weeks.
CREATE TABLE IF NOT EXISTS spill_reports (
  url TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source TEXT,
  published TIMESTAMPTZ,
  kind TEXT NOT NULL CHECK (kind IN ('spill', 'reopen')),
  places JSONB NOT NULL DEFAULT '[]'::jsonb,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spill_reports_published_idx ON spill_reports (published);
ALTER TABLE spill_reports ADD COLUMN IF NOT EXISTS gallons TEXT;
