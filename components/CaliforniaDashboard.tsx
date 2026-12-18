import { redirect } from "next/navigation";
import SandboxDashboard from "@/components/sandbox/SandboxDashboard";
import AccountControl from "@/components/AccountControl";
import { accountRequired } from "@/lib/accessGate";
import { promoEnabled } from "@/lib/promoAccess";
import { loadDashboardData } from "@/lib/loadData";
import { isAlertsConfigured } from "@/lib/alerts";
import { accountStatus } from "@/lib/entitlement";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { isStripeConfigured } from "@/lib/subscription";
import { isPaymentFirstEnabled } from "@/lib/purchase";
import { redactForEntitlement } from "@/lib/paywall";
import { getLocation } from "@/lib/data";
import { featuresFor } from "@/lib/features";
import { loadOutlookNetwork, outlooksEnabled } from "@/lib/outlooks/load";
import { activeSpills, applySpillOverrides, spillImpacts } from "@/lib/spills";
import { loadSpillReports } from "@/lib/spillStore";
import { fetchAllNewsItems, latestNews, getNewsFeedUrls, isNewsEnabled, resolveNewsFilterTerms } from "@/lib/news";

// The CA boards all defer to LA County; a location can name its own authority
// via LocationConfig.advisory.
const DEFAULT_ADVISORY = {
  label: "LA County Department of Public Health",
  href: "http://publichealth.lacounty.gov/phcommon/public/eh/water_quality/beach_grades.cfm",
};

const SIGNED_OUT = { entitled: false, signedIn: false, state: { kind: "free" as const } };

/**
 * The California forecast app, server half. Rendered by /california, and by /
 * for a signed-out visitor, where `gated` is set: the dashboard opens, the map
 * and search work, and beaches open up to a daily limit; past it, and for My
 * Beaches, the factors and alerts, a free account is asked for
 * first (components/sandbox/AccountGate.tsx). A gated visitor is known to be
 * signed out, so their account is not looked up and the data is redacted
 * exactly as for a free account.
 */
export default async function CaliforniaDashboard({ gated = false, pro, welcome, initialBeach = null }: {
  gated?: boolean;
  /** A shared beach page (/california/beach/<slug>) opens on that beach, even when gated. */
  initialBeach?: string | null;
  pro?: string;
  welcome?: string;
}) {
  const config = getLocation("california")!;
  const features = featuresFor("california");
  // A signup form we cannot record anything from is worse than no form, so the
  // card hides itself when the database isn't wired up (see lib/alerts.ts).
  const alertsEnabled = features.beachAlerts && isAlertsConfigured();
  const newsEnabled = isNewsEnabled();
  const newsFilterTerms = resolveNewsFilterTerms(config.slug, config.newsFilterTerms);
  const [{ beaches: modelBeaches, predictionDate, generatedAt }, feedItems, access] = await Promise.all([
    loadDashboardData(config),
    newsEnabled ? fetchAllNewsItems(getNewsFeedUrls(), newsFilterTerms) : Promise.resolve([]),
    gated ? Promise.resolve(SIGNED_OUT) : accountStatus(),
  ]);

  const { entitled } = access;
  // Accounts required: proxy.ts already sent signed-out readers of /california
  // to /; this is the server's own check, in case the proxy is bypassed.
  if (!gated && accountRequired() && !access.signedIn) redirect("/");
  // The panel shows the newest few; the spill check below reads every item.
  const news = latestNews(feedItems);

  // Sewage spills reported in the news override the model at the beaches they
  // close (lib/spills.ts). Done here, before the paywall boundary below, so the
  // free summary and the ticker are built from the overridden reading too.
  const allBeaches = newsEnabled
    ? applySpillOverrides(modelBeaches, spillImpacts(activeSpills(await loadSpillReports(feedItems)), modelBeaches))
    : modelBeaches;

  // THE SECURITY BOUNDARY. Everything below this line runs on data that has
  // already had the paid half removed, and `beaches` is handed whole to
  // SandboxDashboard — a client component — so anything still attached here is
  // serialised into the page and readable from view-source. Blurring downstream
  // hides nothing.
  const beaches = redactForEntitlement(allBeaches, { entitled, features, publicTodayInsights: true });

  const openForecast = entitled && pro === "activated";
  // Just made a free account on /sign-up.
  const welcomeFree = access.signedIn && !entitled && welcome === "free";
  // Water Quality Outlooks: null (and no file read) unless NEPTUNE_OUTLOOKS_ENABLED
  // is "true". Forecast payloads are not attached here; the client already has
  // the redacted `beaches` and joins on station code, so nothing paid is
  // serialised twice and the paywall boundary above stays the only one.
  const outlooks = outlooksEnabled()
    ? await loadOutlookNetwork({ forecastBeaches: [], displayNames: config.beachNames })
    : null;
  // The today-vs-yesterday ticker. A DELIBERATE, NARROW EXCEPTION to the
  // paywall boundary above: it reads `allBeaches` (unredacted) so that
  // yesterday's headline percentage is public. Only that one number per
  // beach crosses, as a plain integer; every past day on `beaches` stays
  // locked, and earlier days and the forecast stay Pro-only.
  const tickerItems = allBeaches.flatMap((beach) => {
    const before = new Date(`${beach.predictionDate}T12:00:00Z`);
    before.setUTCDate(before.getUTCDate() - 1);
    const yesterdayDate = before.toISOString().slice(0, 10);
    const yesterday = beach.pastDays.find((day) => day.date === yesterdayDate);
    if (!yesterday || !Number.isFinite(beach.probability) || !Number.isFinite(yesterday.probability)) return [];
    const pct = (p: number) => Math.round(Math.max(0, Math.min(1, p)) * 100);
    return [{ code: beach.code, name: beach.name, today: pct(beach.probability), yesterday: pct(yesterday.probability), status: beach.status }];
  });
  return (
    <SandboxDashboard
      beaches={beaches}
      predictionDate={predictionDate}
      updatedAt={generatedAt}
      fallbackCenter={config.mapFallbackCenter}
      listTopStations={config.listTopStations}
      entitled={entitled}
      signedIn={access.signedIn}
      accountState={access.state}
      alertsEnabled={alertsEnabled}
      openForecast={openForecast}
      welcomeFree={welcomeFree}
      checkoutReady={isClerkConfigured() && isStripeConfigured() && isPaymentFirstEnabled()}
      promoReady={promoEnabled()}
      account={<AccountControl location={config.slug} />}
      news={news}
      newsEnabled={newsEnabled}
      advisory={config.advisory ?? DEFAULT_ADVISORY}
      outlooks={outlooks}
      tickerItems={tickerItems}
      gated={gated}
      initialBeach={initialBeach}
    />
  );
}
