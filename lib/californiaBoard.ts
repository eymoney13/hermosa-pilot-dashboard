import "server-only";
import { getLocation, type DashboardData } from "./data";
import { loadDashboardData } from "./loadData";
import { fetchAllNewsItems, getNewsFeedUrls, isNewsEnabled, resolveNewsFilterTerms, type NewsItem } from "./news";
import { activeSpills, applySpillOverrides, spillImpacts } from "./spills";
import { loadSpillReports } from "./spillStore";

/**
 * The California board's readings, as the model published them with the news
 * feed's sewage-spill overrides applied (lib/spills.ts).
 *
 * UNREDACTED. Every caller must pass `beaches` through redactForEntitlement
 * (lib/paywall.ts) before any of it leaves the server: the web dashboard and
 * the mobile API (/api/v1) both do. Shared so the two cannot drift into giving
 * the same reader different readings.
 */
export async function loadCaliforniaBoard(): Promise<DashboardData & { newsEnabled: boolean; feedItems: NewsItem[] }> {
  const config = getLocation("california")!;
  const newsEnabled = isNewsEnabled();
  const [data, feedItems] = await Promise.all([
    loadDashboardData(config),
    newsEnabled
      ? fetchAllNewsItems(getNewsFeedUrls(), resolveNewsFilterTerms(config.slug, config.newsFilterTerms))
      : Promise.resolve([] as NewsItem[]),
  ]);
  const beaches = newsEnabled
    ? applySpillOverrides(data.beaches, spillImpacts(activeSpills(await loadSpillReports(feedItems)), data.beaches))
    : data.beaches;
  return { ...data, beaches, newsEnabled, feedItems };
}
