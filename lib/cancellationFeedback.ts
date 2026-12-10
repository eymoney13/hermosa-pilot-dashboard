import { subscriptionDb } from "@/lib/subscription";

/**
 * Why people cancel Pro. Every field is optional; a submission with nothing
 * filled in is not stored.
 *
 * Self-creating like forecast_requests: Preview deployments get a Neon branch
 * copied from the parent when it was first deployed, so a table added later is
 * missing there. Must match scripts/cancellation-feedback-schema.sql.
 */
export const CANCELLATION_FEEDBACK_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS cancellation_feedback (
  id BIGSERIAL PRIMARY KEY,
  clerk_user_id TEXT NOT NULL,
  stripe_subscription_id TEXT,
  no_forecast_at_beach BOOLEAN NOT NULL DEFAULT false,
  too_expensive BOOLEAN NOT NULL DEFAULT false,
  comment TEXT CHECK (length(comment) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
)`,
  `CREATE INDEX IF NOT EXISTS cancellation_feedback_created_idx ON cancellation_feedback (created_at DESC)`,
];

export const CANCELLATION_COMMENT_MAX = 2000;

export interface CancellationFeedback {
  noForecastAtBeach: boolean;
  tooExpensive: boolean;
  comment: string | null;
}

export function parseCancellationFeedback(form: FormData): CancellationFeedback {
  const raw = form.get("comment");
  const comment = typeof raw === "string" ? raw.trim().slice(0, CANCELLATION_COMMENT_MAX) : "";
  return {
    noForecastAtBeach: form.get("no_forecast_at_beach") === "on",
    tooExpensive: form.get("too_expensive") === "on",
    comment: comment || null,
  };
}

export function hasFeedback(f: CancellationFeedback): boolean {
  return f.noForecastAtBeach || f.tooExpensive || f.comment !== null;
}

export async function saveCancellationFeedback(
  clerkUserId: string,
  stripeSubscriptionId: string | null,
  f: CancellationFeedback,
): Promise<void> {
  if (!hasFeedback(f)) return;
  const sql = subscriptionDb();
  for (const statement of CANCELLATION_FEEDBACK_SCHEMA) await sql.query(statement);
  await sql`INSERT INTO cancellation_feedback
    (clerk_user_id, stripe_subscription_id, no_forecast_at_beach, too_expensive, comment)
    VALUES (${clerkUserId}, ${stripeSubscriptionId}, ${f.noForecastAtBeach}, ${f.tooExpensive}, ${f.comment})`;
}

export interface CancellationResponse {
  id: number;
  clerkUserId: string;
  noForecastAtBeach: boolean;
  tooExpensive: boolean;
  comment: string | null;
  createdAt: number;
}

/** Every response, newest first, for the admin accounts page. */
export async function listCancellationFeedback(): Promise<CancellationResponse[]> {
  const sql = subscriptionDb();
  for (const statement of CANCELLATION_FEEDBACK_SCHEMA) await sql.query(statement);
  const rows = await sql`SELECT id, clerk_user_id, no_forecast_at_beach, too_expensive, comment, created_at
    FROM cancellation_feedback ORDER BY created_at DESC LIMIT 500`;
  return rows.map((r) => ({
    id: Number(r.id),
    clerkUserId: r.clerk_user_id as string,
    noForecastAtBeach: r.no_forecast_at_beach as boolean,
    tooExpensive: r.too_expensive as boolean,
    comment: (r.comment as string | null) ?? null,
    createdAt: new Date(r.created_at as string).getTime(),
  }));
}
