import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import LandingPage from "@/components/landing/LandingPage";
import { accountRequired } from "@/lib/accessGate";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { isStripeConfigured } from "@/lib/subscription";
import { isPaymentFirstEnabled } from "@/lib/purchase";
import { isAlertsConfigured } from "@/lib/alerts";
import { featuresFor } from "@/lib/features";
import { LANDING_PREVIEW_BEACH } from "@/lib/landingPreview";
import { californiaCoverage } from "@/lib/coverage";
import CaliforniaDashboard from "@/components/CaliforniaDashboard";
import LandingExposure from "@/components/LandingExposure";
import {
  LANDING_ID_COOKIE,
  LANDING_ID_HEADER,
  distinctIdFromPosthogCookie,
  evaluateLandingVariant,
  forcedVariant,
  posthogCookieName,
  type LandingVariant,
} from "@/lib/landingExperiment";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Neptune · Daily bacteria forecasts for California beaches",
  description: "Know if the water's safe before you go. Neptune predicts today's bacteria risk at California beaches. Free account, or try Pro free for 14 days for the next 3 days' forecast.",
  alternates: { canonical: "https://dashboard.projectneptune.co/" },
  openGraph: {
    title: "Neptune · Know if the water's safe before you go",
    description: "Daily bacteria forecasts for California beaches.",
    url: "https://dashboard.projectneptune.co/",
    siteName: "Neptune",
    images: [{ url: "/home-hero/hermosa-pier.jpg" }],
  },
};

// The query string travels with every redirect. QR codes and shared links
// point at the bare domain with ?utm_source=..., and dropping it here would
// lose the attribution before PostHog ever loads on /california.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of [value ?? []].flat()) query.append(key, item);
  }
  const qs = query.toString();
  const app = qs ? `/california?${qs}` : "/california";

  // Accounts not required: / is just the way into the forecast app, as before.
  if (!accountRequired()) redirect(app);
  // Signed in, free or Pro: straight to the app.
  if ((await auth()).userId) redirect(app);

  // Signed out: the landing page test (lib/landingExperiment.ts). ?landing=
  // forces a variant for QA and records no exposure. Otherwise PostHog picks,
  // and if it cannot answer, the control is shown and nothing is recorded.
  const forced = forcedVariant(params.landing);
  let variant: LandingVariant = forced ?? "control";
  let exposed = false;
  if (!forced) {
    const jar = await cookies();
    const phCookie = posthogCookieName();
    const distinctId =
      distinctIdFromPosthogCookie(phCookie ? jar.get(phCookie)?.value : undefined) ??
      (await headers()).get(LANDING_ID_HEADER) ??
      jar.get(LANDING_ID_COOKIE)?.value ??
      null;
    const assigned = distinctId ? await evaluateLandingVariant(distinctId) : null;
    if (assigned) { variant = assigned; exposed = true; }
  }

  // Test: the dashboard itself, gated on search, the map and every beach.
  if (variant === "test") {
    return <>
      {exposed && <LandingExposure variant="test" />}
      <CaliforniaDashboard gated />
    </>;
  }

  // Control: the landing page, with the free account and Pro side by side.
  return (<>
    {exposed && <LandingExposure variant="control" />}
    <LandingPage
      beach={LANDING_PREVIEW_BEACH}
      coverage={await californiaCoverage()}
      checkoutReady={isClerkConfigured() && isStripeConfigured() && isPaymentFirstEnabled()}
      alertsEnabled={featuresFor("california").beachAlerts && isAlertsConfigured()}
    />
  </>);
}
