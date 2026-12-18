import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import CaliforniaDashboard from "@/components/CaliforniaDashboard";
import { accountRequired } from "@/lib/accessGate";
import { beachForSlug, beachSlugs, BEACH_PATH } from "@/lib/beachSlug";
import { getLocation } from "@/lib/data";
import { loadDashboardData } from "@/lib/loadData";

export const dynamic = "force-dynamic";

const SITE = "https://dashboard.projectneptune.co";

// One read per request, shared by the metadata and the page.
const roster = cache(async () => (await loadDashboardData(getLocation("california")!)).beaches);

async function beachFor(slug: string) {
  const beaches = await roster();
  const beach = beachForSlug(beaches, slug);
  return beach ? { beach, slug: beachSlugs(beaches).get(beach.code)! } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const found = await beachFor((await params).slug);
  if (!found) return { title: "Beach not found · Neptune" };
  const { beach, slug } = found;
  // No reading in the title or preview: link previews are cached by the apps
  // they are shared in for days, and today's risk would go stale there.
  const title = `${beach.name} water quality today · Neptune`;
  const description = `Is the water safe at ${beach.name}? Neptune's daily bacteria forecast, updated every morning.`;
  const url = `${SITE}${BEACH_PATH}${slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: "Neptune", images: [{ url: "/home-hero/hermosa-pier.jpg" }] },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * A shared beach page. Open to everyone, even with accounts required: a
 * signed-out visitor sees this one beach as a free account would (the data is
 * redacted the same way), and opening any other beach, My Beaches or the star
 * asks for a free account, as at /.
 */
export default async function BeachPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pro?: string; welcome?: string }>;
}) {
  const found = await beachFor((await params).slug);
  if (!found) notFound();
  const signedOut = accountRequired() && !(await auth()).userId;
  const { pro, welcome } = await searchParams;
  return <CaliforniaDashboard gated={signedOut} pro={pro} welcome={welcome} initialBeach={found.beach.code} />;
}
