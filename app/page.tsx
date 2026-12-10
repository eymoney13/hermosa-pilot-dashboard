import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import LandingPage from "@/components/landing/LandingPage";
import { accountRequired } from "@/lib/accessGate";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { isStripeConfigured } from "@/lib/subscription";
import { isPaymentFirstEnabled } from "@/lib/purchase";
import { isAlertsConfigured } from "@/lib/alerts";
import { featuresFor } from "@/lib/features";
import { loadDashboardData } from "@/lib/loadData";
import { getLocation, orderForList, type BeachData } from "@/lib/data";

// The beach the landing page shows: the board's top beach that has its next
// three days published, so the Pro card has real days to show. null if none.
async function previewBeach(): Promise<BeachData | null> {
  const config = getLocation("california");
  if (!config) return null;
  try {
    const { beaches } = await loadDashboardData(config);
    return orderForList(beaches, config.listTopStations)
      .find((b) => b.forecast.filter((d) => d.date > b.predictionDate && !d.locked).length >= 3) ?? null;
  } catch {
    return null;
  }
}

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
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of [value ?? []].flat()) query.append(key, item);
  }
  const qs = query.toString();
  const app = qs ? `/california?${qs}` : "/california";

  // Accounts not required: / is just the way into the forecast app, as before.
  if (!accountRequired()) redirect(app);
  // Signed in, free or Pro: straight to the app.
  if ((await auth()).userId) redirect(app);

  // Signed out: the landing page, with the free account and Pro side by side.
  return (
    <LandingPage
      beach={await previewBeach()}
      checkoutReady={isClerkConfigured() && isStripeConfigured() && isPaymentFirstEnabled()}
      alertsEnabled={featuresFor("california").beachAlerts && isAlertsConfigured()}
    />
  );
}
