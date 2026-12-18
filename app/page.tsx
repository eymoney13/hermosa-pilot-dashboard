import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { accountRequired } from "@/lib/accessGate";
import CaliforniaDashboard from "@/components/CaliforniaDashboard";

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

  // Signed out: the dashboard itself, no landing page. They can look around
  // the map and search and open a few beaches a day; past that, and for My
  // Beaches, the factors and alerts, a free account is asked for.
  return <CaliforniaDashboard gated />;
}
