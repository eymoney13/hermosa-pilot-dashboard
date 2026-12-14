import DirectCheckout from "@/components/DirectCheckout";
import { notFound } from "next/navigation";
import Link from "next/link";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { isProPlan, isStripeConfigured } from "@/lib/subscription";
import { isPaymentFirstEnabled } from "@/lib/purchase";
import { startCheckout } from "./actions";
import { paywalledReturnPath } from "@/lib/paywall";
import { PRO_TRIAL_DAYS } from "@/lib/proPlans";
export const dynamic = "force-dynamic";
export const metadata = { title: "Opening secure checkout", robots: { index: false, follow: false } };
export default async function Start({ searchParams }: { searchParams: Promise<{from?: string; plan?: string; error?: string; switched?: string}> }) {
  if (!isClerkConfigured() || !isStripeConfigured() || !isPaymentFirstEnabled()) notFound();
  const query = await searchParams;
  // Two ways in: the landing page (/) and the Pro card inside the app. Stripe's
  // back link returns to the plan cards on whichever one it was.
  const from = query.from === "/" ? "/" : paywalledReturnPath(query.from) === "/california" ? "/california" : null;
  if (!from) notFound();
  const back = from === "/" ? "/#pricing" : "/california#sandbox-pro";
  const plan = isProPlan(query.plan) ? query.plan : "monthly";
  // The same action the landing page and the sign-in gate submit to directly.
  const checkout = startCheckout.bind(null, plan, from);
  return <main className="mx-auto max-w-lg px-6 py-20">
    <h1 className="text-2xl font-semibold">{query.error ? "Checkout is temporarily unavailable" : "Opening secure checkout…"}</h1>
    <p className="mt-4">Start your {PRO_TRIAL_DAYS}-day free trial securely with Stripe, then activate your Pro account. You won’t be charged until the trial ends, and you can cancel anytime before then.</p>
    <DirectCheckout action={checkout} plan={plan} autoStart={!query.error} entry={query.switched === "1" ? "switched_on_stripe" : from === "/" ? "landing" : "app"} />
    <p className="mt-6"><Link className="underline" href="/pro/recover">Already subscribed? Recover your purchase</Link></p>
    <p className="mt-4"><Link className="underline" href={back}>Back to Neptune</Link></p>
  </main>;
}
