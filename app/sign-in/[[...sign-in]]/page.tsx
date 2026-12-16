import { currentUser } from "@clerk/nextjs/server";
import { syncPurchase } from "@/lib/purchase";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SignIn } from "@clerk/nextjs";
import { isClerkConfigured } from "@/lib/clerkConfig";
import AuthPageTracker from "@/components/AuthPageTracker";

// Where a reader signs back in, free or Pro: from the free-account gate, the
// account control in the header, or a link in a Pro email. Without a purchase
// in hand, "Sign up" leads to the free account.
//
// Catch-all segment because Clerk routes its own sub-steps (factor-one,
// factor-two, sso-callback) underneath this path.

export const metadata: Metadata = {
  title: "Sign in · Neptune Pro",
  // Nothing to gain from indexing a sign-in form.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SignInPage({searchParams}: {searchParams: Promise<{purchase?: string; next?: string}>}) {
  // 404 rather than a broken widget when Clerk is not wired up. A page that
  // renders a dead form is worse than a page that admits it is not there.
  if (!isClerkConfigured()) notFound();

  const query = await searchParams;
  const purchaseId = query.purchase ?? (await cookies()).get("neptune_activation")?.value;
  // Only known pages, never an arbitrary URL: an open redirect after sign-in is a phishing tool.
  let target = query.next === "/admin/accounts" ? query.next : "/california";
  let receipt = null;
  try { if (purchaseId) receipt = await syncPurchase(purchaseId); } catch { /* Invalid receipt never grants access. */ }
  if (receipt?.active) target = `/pro/activate?session_id=${encodeURIComponent(purchaseId!)}`;
  if (await currentUser()) redirect(target);
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-6 py-16">
      <AuthPageTracker page="sign_in" flow={receipt?.active ? "pro" : "return"} />
      <SignIn routing="hash" initialValues={receipt?.active ? { emailAddress: receipt.email } : undefined} forceRedirectUrl={target} signUpUrl={receipt?.active ? `/sign-up?purchase=${encodeURIComponent(purchaseId!)}` : "/sign-up"} />
    </main>
  );
}
