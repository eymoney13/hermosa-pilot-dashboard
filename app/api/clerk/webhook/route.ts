import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { NextRequest } from "next/server";
import { sendWelcomeEmail } from "@/lib/welcomeEmail";

// Clerk calls this when an account is created (Clerk dashboard → Webhooks,
// subscribed to user.created). The signature is checked with
// CLERK_WEBHOOK_SIGNING_SECRET; anything unsigned is rejected.
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let event;
  try { event = await verifyWebhook(request); }
  catch { return new Response("Invalid signature", { status: 400 }); }

  if (event.type !== "user.created") return new Response("Ignored", { status: 200 });
  const user = event.data;
  const primary = user.email_addresses.find((e) => e.id === user.primary_email_address_id) ?? user.email_addresses[0];
  if (!primary?.email_address) return new Response("No email", { status: 200 });

  try {
    const result = await sendWelcomeEmail(user.id, primary.email_address);
    return Response.json({ result });
  } catch (error) {
    // A 5xx makes Clerk retry later; the send was released so the retry can go out.
    console.error("[clerk/webhook] welcome email failed:", error instanceof Error ? error.message : error);
    return new Response("Welcome email failed", { status: 500 });
  }
}
