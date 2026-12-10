-- Optional answers from the /pro/cancel page. Must match
-- lib/cancellationFeedback.ts, which also creates it on first use.
CREATE TABLE IF NOT EXISTS cancellation_feedback (
  id BIGSERIAL PRIMARY KEY,
  clerk_user_id TEXT NOT NULL,
  stripe_subscription_id TEXT,
  no_forecast_at_beach BOOLEAN NOT NULL DEFAULT false,
  too_expensive BOOLEAN NOT NULL DEFAULT false,
  comment TEXT CHECK (length(comment) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cancellation_feedback_created_idx ON cancellation_feedback (created_at DESC);
