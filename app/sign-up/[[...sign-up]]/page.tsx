import { SignUp } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { isClerkConfigured } from "@/lib/clerkConfig";
import Link from "next/link";
import AuthPageTracker from "@/components/AuthPageTracker";
import { syncPurchase } from "@/lib/purchase";
export const metadata = { title: "Create your account · Neptune", robots: {index: false, follow: false}, referrer: "no-referrer" as const };
export default async function SignUpPage({searchParams}: {searchParams: Promise<{purchase?: string}>}) {
  if (!isClerkConfigured()) notFound();
  const session = (await searchParams).purchase ?? (await cookies()).get("neptune_activation")?.value;
  // No purchase: the free account. Everyone needs one to use Neptune; Pro is
  // offered on the landing page, and again inside the app.
  if (!session) {
    if (await currentUser()) redirect("/california");
    return <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-gray-50 px-6 py-16">
      <div className="max-w-md text-center"><h1 className="text-2xl font-semibold">Create your free Neptune account</h1><p className="mt-3">Today’s bacteria forecast for every California beach we cover, the map and search, and one saved beach.</p></div>
      <AuthPageTracker page="sign_up" flow="free" />
      <SignUp routing="hash" forceRedirectUrl="/california?welcome=free" signInUrl="/sign-in" />
      <p className="text-sm text-gray-600">Want the next 3 days too? <Link className="font-semibold text-teal-700 underline" href="/#pricing">See Pro plans</Link></p>
    </main>;
  }
  let purchase = null;
  try { purchase = await syncPurchase(session); } catch { /* Failed receipt validation never opens signup. */ }
  if (!purchase?.active) redirect("/pro/recover");
  const target = `/pro/activate?session_id=${encodeURIComponent(session)}`;
  if (await currentUser()) redirect(target);
  return <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-gray-50 px-6 py-16">
    <div className="max-w-md text-center"><h1 className="text-2xl font-semibold">Finish creating your account</h1><p className="mt-3">{purchase.freeUntil ? "Your free Neptune Pro is ready. " : purchase.trialEnds ? "Your Neptune Pro free trial has started. " : "Your Neptune Pro payment is confirmed. "}Set a password and verify your checkout email once to open Neptune Pro.</p></div>
    <AuthPageTracker page="sign_up" flow="pro" />
    <SignUp routing="hash" initialValues={{ emailAddress: purchase.email }} forceRedirectUrl={target} signInForceRedirectUrl={target} signInUrl={`/sign-in?purchase=${encodeURIComponent(session)}`} />
  </main>;
}
