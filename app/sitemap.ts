import type { MetadataRoute } from "next";
import { getLocation, LOCATIONS } from "@/lib/data";
import { accountRequired } from "@/lib/accessGate";
import { loadDashboardData } from "@/lib/loadData";
import { beachSlugs, BEACH_PATH } from "@/lib/beachSlug";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // With accounts required the forecast app is behind sign-in, and the
  // dashboard at / (gated, see app/page.tsx) is the public front door.
  const pages = accountRequired() ? ["/"] : Object.values(LOCATIONS).filter(c => !c.noindex && c.slug !== "southbay").map(c => `/${c.slug}`);
  pages.push(...["how-it-works", "stories", "team", "terms", "privacy"].map(p => `/california/${p}`));
  // Each beach's own page is public either way (app/california/beach/[slug]).
  const { beaches } = await loadDashboardData(getLocation("california")!);
  pages.push(...[...beachSlugs(beaches).values()].map(slug => `${BEACH_PATH}${slug}`));
  return pages.map(path => ({url: `https://dashboard.projectneptune.co${path}`}));
}
