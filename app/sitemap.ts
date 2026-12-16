import type { MetadataRoute } from "next";
import { LOCATIONS } from "@/lib/data";
import { accountRequired } from "@/lib/accessGate";
export default function sitemap(): MetadataRoute.Sitemap {
  // With accounts required the forecast app is behind sign-in, and the
  // dashboard at / (gated, see app/page.tsx) is the public front door.
  const pages = accountRequired() ? ["/"] : Object.values(LOCATIONS).filter(c => !c.noindex && c.slug !== "southbay").map(c => `/${c.slug}`);
  pages.push(...["how-it-works", "stories", "team", "terms", "privacy"].map(p => `/california/${p}`));
  return pages.map(path => ({url: `https://dashboard.projectneptune.co${path}`}));
}
