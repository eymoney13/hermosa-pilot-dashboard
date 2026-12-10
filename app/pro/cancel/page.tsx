import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { paywalledReturnPath } from "@/lib/paywall";
import { isPaymentFirstEnabled } from "@/lib/purchase";
import { CANCELLATION_COMMENT_MAX, parseCancellationFeedback, saveCancellationFeedback } from "@/lib/cancellationFeedback";
import {
  createBillingPortalSession,
  createCancelPortalSession,
  entitlementFrom,
  getAccountSubscription,
  getStripeCustomerId,
  isLiveBillingEnabled,
  isStripeConfigured,
} from "@/lib/subscription";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Cancel Neptune Pro",
  robots: { index: false, follow: false },
};

function billingAvailable() {
  return isClerkConfigured() && isStripeConfigured() && (isLiveBillingEnabled() || isPaymentFirstEnabled());
}

export default async function ProCancelPage({ searchParams }: {
  searchParams: Promise<{ from?: string; error?: string; preview?: string }>;
}) {
  const query = await searchParams;
  if (process.env.NODE_ENV === "development" && query.preview) {
    return <CancelView managePath="/pro/manage?from=%2Fcalifornia" preview />;
  }
  if (!billingAvailable()) notFound();
  const returnTo = paywalledReturnPath(query.from ?? "/california");
  if (!returnTo) notFound();
  const managePath = `/pro/manage?from=${encodeURIComponent(returnTo)}`;
  const cancelPath = `/pro/cancel?from=${encodeURIComponent(returnTo)}`;
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  const subscription = await getAccountSubscription(userId);
  // Only a paid, live subscription has anything to cancel. Free promo access
  // ends on its own.
  if (!subscription || !entitlementFrom(subscription) || subscription.promo_access_ends_at) redirect(managePath);

  async function submit(form: FormData) {
    "use server";
    // Reauthorize; nothing about the account comes from the browser.
    if (!billingAvailable()) notFound();
    const { userId: accountId } = await auth();
    if (!accountId) redirect("/sign-in");
    const sub = await getAccountSubscription(accountId);
    const customer = await getStripeCustomerId(accountId);
    if (!sub || !customer) redirect(managePath);
    // Feedback is a nice-to-have: a database hiccup must never block a cancel.
    try { await saveCancellationFeedback(accountId, sub.stripe_subscription_id, parseCancellationFeedback(form)); }
    catch (err) { console.error("cancellation feedback not saved", err); }
    let url: string;
    try { url = await createCancelPortalSession(customer, sub.stripe_subscription_id, managePath); }
    catch {
      // e.g. already set to cancel at period end: fall back to the full portal.
      try { url = await createBillingPortalSession(customer, managePath); }
      catch { redirect(`${cancelPath}&error=billing`); }
    }
    redirect(url);
  }

  return <CancelView managePath={managePath} action={submit} error={query.error} />;
}

function CancelView({ managePath, action, error, preview = false }: {
  managePath: string;
  action?: (form: FormData) => Promise<void>;
  error?: string;
  preview?: boolean;
}) {
  return <main className="mx-auto max-w-2xl px-6 py-16 sm:py-24">
    {preview && <p className="mb-6 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Local preview · nothing is saved or canceled</p>}
    <Link href={managePath} className="text-sm text-teal-800 underline underline-offset-4">Back to your subscription</Link>
    <h1 className="mt-10 text-3xl font-semibold tracking-tight">Cancel Neptune Pro</h1>
    <p className="mt-4 text-gray-600">Sorry to see you go. If you have a moment, tell us why.</p>
    <form action={action} className="mt-8 space-y-6">
      <fieldset className="space-y-3">
        <legend className="font-semibold">Why are you cancelling?</legend>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="no_forecast_at_beach" className="mt-1 h-4 w-4 accent-teal-800" />
          <span>Didn&apos;t have a forecast at my beach</span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="too_expensive" className="mt-1 h-4 w-4 accent-teal-800" />
          <span>Too expensive</span>
        </label>
      </fieldset>
      <div>
        <label htmlFor="comment" className="font-semibold">Tell us why you are cancelling</label>
        <textarea id="comment" name="comment" rows={4} maxLength={CANCELLATION_COMMENT_MAX}
          className="mt-2 block w-full rounded-lg border border-gray-300 p-3 focus:border-teal-800 focus:outline-none" />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={preview} className="rounded-lg bg-teal-800 px-5 py-3 font-medium text-white hover:bg-teal-900">Continue to cancel</button>
        <Link href={managePath} className="text-teal-800 underline underline-offset-4">Keep Pro</Link>
      </div>
      <p className="text-sm text-gray-600">You&apos;ll confirm the cancellation in Stripe. You keep Pro until the end of your current paid period.</p>
      {error === "billing" && <p role="alert" className="text-red-700">We couldn’t open Stripe billing. Please try again.</p>}
    </form>
  </main>;
}
