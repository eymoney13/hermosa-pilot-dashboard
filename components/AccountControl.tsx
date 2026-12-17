import { isPaymentFirstEnabled } from "@/lib/purchase";
import Link from "next/link";
import AccountMenuButton from "./AccountMenuButton";
import { auth } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/clerkConfig";
import {
  getStripeCustomerId,
  isLiveBillingEnabled,
  isStripeConfigured,
} from "@/lib/subscription";

// The only place on a board that mentions accounts at all.
//
// Deliberately quiet, and deliberately not a call to action. Free readers do
// not need an account and are never asked for one; this is here so a Pro
// subscriber who cleared their cookies or picked up a different phone has a way
// back in, so a signed-in one has a way out, and so anyone paying can reach
// their billing without emailing us.
//
// An async server component branching on auth(), NOT <SignedIn>/<SignedOut>:
// those two were REMOVED in Clerk Core 3 and throw at runtime rather than
// failing to compile, which took every paywalled board to a 500.
export default async function AccountControl({
  location,
  hideAvatar = false,
}: {
  // Where the billing portal should drop them back. The board they were on,
  // not a fixed guess.
  location: string;
  hideAvatar?: boolean;
}) {
  if (!isClerkConfigured()) return null;

  const { userId } = await auth();
  if (!userId) {
    return (
      <Link
        href="/sign-in"
        className="text-xs text-gray-400 underline-offset-2 transition-colors hover:text-gray-600 hover:underline"
      >
        Sign in
      </Link>
    );
  }

  // Shown to anyone who has ever been a customer, not only to whoever is
  // currently entitled. Someone who has cancelled still needs their invoices,
  // and someone whose card just failed needs to fix it — those are exactly the
  // people for whom a missing billing link is most infuriating.
  // Also behind the kill switch: /pro/manage 404s while billing is off, and a
  // link that leads nowhere is worse than no link.
  const customerId =
    isStripeConfigured() && isLiveBillingEnabled()
      ? await getStripeCustomerId(userId)
      : null;

  const accountHref = customerId || (isStripeConfigured() && isPaymentFirstEnabled())
    ? `/pro/manage?from=${encodeURIComponent(`/${location}`)}`
    : null;

  // One button: the avatar, with Account inside its menu.
  if (!hideAvatar) return <AccountMenuButton accountHref={accountHref} />;

  return accountHref ? (
    <Link
      href={accountHref}
      className="text-xs text-gray-500 underline-offset-2 transition-colors hover:text-gray-800 hover:underline"
    >
      Account
    </Link>
  ) : null;
}
