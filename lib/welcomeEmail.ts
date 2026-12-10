import "server-only";
import { subscriptionDb } from "./subscription";
import { fromAddressEmail, resendApiKey } from "./alertProvider";
import { guardRecipient, isProductionMail } from "./mailGuard";
import { proMailFrom } from "./proMailer";

// The welcome email a new free account gets, sent from app/api/clerk/webhook
// when Clerk reports user.created.
//
// The email itself (subject, text, photo) lives in Resend as a published
// template ("Free user welcome email"), so it can be edited there without a
// deploy. It is found by its alias, free-user-welcome-email (keep that alias
// in Resend); RESEND_WELCOME_TEMPLATE overrides it. An unpublished or
// missing template makes the send fail; Clerk then retries the webhook.

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export function welcomeTemplateId(): string {
  // "Free user welcome email" in Resend.
  return process.env.RESEND_WELCOME_TEMPLATE?.trim() || "free-user-welcome-email";
}

async function sendWelcomeTemplate(email: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const apiKey = resendApiKey();
  const address = fromAddressEmail(proMailFrom() ?? undefined);
  if (!apiKey || !address) throw new Error("Welcome email is not configured");
  // The template supplies the subject. Outside production the recipient is
  // swapped for the sandbox inbox, and the subject says so.
  const guarded = guardRecipient(email, "Welcome email");
  const res = await fetchImpl(RESEND_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `Neptune <${address}>`,
      to: [guarded.to],
      // The email asks people to reply, and promises it reaches both founders.
      reply_to: ["ethan@projectneptune.co", "max@projectneptune.co"],
      template: { id: welcomeTemplateId() },
      ...(isProductionMail() ? {} : { subject: guarded.subject }),
    }),
  });
  if (!res.ok) {
    // Status and Resend's error name only: the body can echo the recipient.
    let name = "";
    try { name = String(((await res.json()) as { name?: unknown })?.name ?? ""); } catch {}
    throw new Error(`Resend rejected welcome email (${res.status}${name ? ` ${name}` : ""})`);
  }
}

// One row per account that has been sent the welcome email. Clerk retries a
// webhook it thinks failed, so the row is claimed before sending and released
// if the send fails, so a retry can try again. Self-creating, like
// forecast_requests, so Preview database branches work without a migration.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS welcome_emails (
  clerk_user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
)`,
];

export type WelcomeResult = "sent" | "already-sent" | "paid-first";

export async function sendWelcomeEmail(clerkUserId: string, email: string): Promise<WelcomeResult> {
  const sql = subscriptionDb();
  for (const statement of SCHEMA) await sql.query(statement);
  // Someone who paid before creating their account is Pro, not free, and has
  // already had the Pro activation email.
  const paid = await sql`SELECT 1 FROM pro_subscriptions
    WHERE lower(checkout_email) = lower(${email}) AND status IN ('active', 'trialing', 'past_due') LIMIT 1`;
  if (paid.length) return "paid-first";
  const claimed = await sql`INSERT INTO welcome_emails (clerk_user_id, email) VALUES (${clerkUserId}, ${email})
    ON CONFLICT (clerk_user_id) DO NOTHING RETURNING clerk_user_id`;
  if (!claimed.length) return "already-sent";
  try {
    await sendWelcomeTemplate(email);
  } catch (error) {
    await sql`DELETE FROM welcome_emails WHERE clerk_user_id = ${clerkUserId}`;
    throw error;
  }
  return "sent";
}
