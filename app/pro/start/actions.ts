"use server";

import { redirect } from "next/navigation";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { isProPlan, isStripeConfigured } from "@/lib/subscription";
import { isPaymentFirstEnabled, startPurchase } from "@/lib/purchase";

/**
 * Open Stripe checkout for a Pro plan and redirect there. Used by
 * /pro/start's own form, and straight from the "Start free trial" buttons on
 * the landing page and the sign-in gate (components/StartCheckoutForm.tsx), so
 * a click goes to Stripe without loading /pro/start first. On failure it falls
 * back to /pro/start, which says checkout is unavailable and offers a retry.
 *
 * Every argument arrives from the browser, so each is checked here, exactly
 * as /pro/start checks its query string.
 */
export async function startCheckout(rawPlan: string, rawFrom: string, form: FormData) {
  if (!isClerkConfigured() || !isStripeConfigured() || !isPaymentFirstEnabled()) redirect("/");
  const plan = isProPlan(rawPlan) ? rawPlan : "monthly";
  const from = rawFrom === "/california" ? "/california" : "/";
  const back = from === "/" ? "/#pricing" : "/california#sandbox-pro";
  let url: string;
  try {
    url = await startPurchase(plan, "", String(form.get("ph_id") ?? ""), String(form.get("attempt") ?? ""), undefined, back);
  } catch (error) {
    const diagnostic = error as { code?: string; type?: string } | null;
    console.error("[pro/start] checkout failed", JSON.stringify({ code: diagnostic?.code, type: diagnostic?.type }));
    // Locally only: the whole error, since the line above is kept free of details for production logs.
    if (process.env.NODE_ENV === "development") console.error("[pro/start] (dev) checkout error:", error);
    redirect(`/pro/start?from=${encodeURIComponent(from)}&plan=${plan}&error=1`);
  }
  redirect(url);
}
