"use client";
import SandboxSupportLinks from "@/components/sandbox/SandboxSupportLinks";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import posthog from "posthog-js";
import Link from "next/link";
import ProLapsedNotice from "./ProLapsedNotice";
import type { AccountState } from "@/lib/subscription";
import { UserButton } from "@clerk/nextjs";
import { ArrowRight, Bell, ChevronRight, List, Map, MapPin, Maximize2, Minimize2, Search, Star, Waves, X } from "lucide-react";
import { beachSlugs, BEACH_PATH } from "@/lib/beachSlug";
import ShareBeachButton from "./ShareBeachButton";
import { useSignedOutBeachLimit } from "./useSignedOutBeachLimit";
import { PRO_TRIAL_DAYS } from "@/lib/proPlans";
import { formatMonthDayYear, STATUS_BAND, type BeachData } from "@/lib/data";
import type { NewsItem } from "@/lib/news";
import { beachProperties, type CtaLocation } from "@/lib/analytics";
import OverviewMapClient from "../OverviewMapClient";
import NewsTab from "../NewsTab";
import BeachNeighborNav from "@/components/BeachNeighborNav";
import SandboxBeachDetail, { bandClass } from "./SandboxBeachDetail";
import SandboxProOffer from "./SandboxProOffer";
import TrustWelcome from "./TrustWelcome";
import AccountGate, { type GateTrigger } from "./AccountGate";
import SandboxMenu from "./SandboxMenu";
import CaliforniaAlertSignup, { type CaliforniaAlertSignupHandle } from "@/components/CaliforniaAlertSignup";
import alertStyles from "@/components/CaliforniaAlertSignup.module.css";
import SandboxYourNeptune from "./SandboxYourNeptune";
import NearbyBeaches from "./NearbyBeaches";
import CheckoutReturnTracker from "../CheckoutReturnTracker";
import MyBeaches, { StarButton } from "./MyBeaches";
import { forecastStar, outlookStar } from "./useStarredBeaches";
import HeroBackdrop from "./HeroBackdrop";
import { advisoryForCounty } from "@/lib/advisories";
import { useBeachOrigin } from "./useBeachOrigin";
import BeachSearch from "./BeachSearch";
import RiskTicker, { type TickerItem } from "./RiskTicker";
import NeptuneMark from "./NeptuneMark";
import s from "./SandboxDashboard.module.css";
import { montserrat } from "@/lib/fonts/montserrat";
import type { OutlookNetwork, BeachSite, OutlookStation, SiteStation } from "@/lib/outlooks/types";
import type { MapFocus, OutlookPin } from "../OverviewMap";
import { COASTAL_CITIES, DEFAULT_CITY_ZOOM, type CoastalCity } from "@/lib/coastalCities";
import OutlookDetail from "../outlooks/OutlookDetail";
import o from "../outlooks/Outlooks.module.css";
import { groupByCounty, outlookListSites, registryCounties } from "@/lib/outlooks/board";

// The homepage's type, shared with How Neptune Works and Why It Matters.

type Layer = "all" | "forecasts" | "outlooks";
/** "home" is the Search tab, "saved" the My Beaches tab. */
type View = "home" | "list" | "map" | "news" | "saved";
const NO_BEACHES: BeachData[] = [];

/** What is on screen, kept in each browser history entry; see the popstate handler. */
type NavState = {
  view: View;
  selected: string | null;
  outlook: { siteId: string; code: string } | null;
  city: string | null;
  beachFocus: MapFocus | null;
};
const NO_PINS: OutlookPin[] = [];
const NO_TICKER: TickerItem[] = [];

// Stops the page scrolling under the full-screen map; returns the undo.
function lockPageScroll() {
  const overflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => { document.body.style.overflow = overflow; };
}

const ORANGE_COUNTY_STATIONS = ["OSB04", "0", "BNB05", "DSB4Z"];

export default function SandboxDashboard({ beaches, predictionDate, updatedAt = null, fallbackCenter, initialBeach = null, entitled, alertsEnabled, checkoutReady, promoReady = false, openForecast = false, welcomeFree = false, signedIn = entitled, accountState, account, news, newsEnabled, advisory, outlooks = null, tickerItems = NO_TICKER, initialView = "home", gated = false }: {
  beaches: BeachData[];
  /** The screen to open on; the homepage search unless a caller (or a test) wants the map. */
  initialView?: "home" | "map";
  /**
   * A beach page to open on: a shared link (/california/beach/<slug>), or a
   * test. Shown even when gated, and not counted against the daily limit.
   */
  initialBeach?: string | null;
  predictionDate: string | null;
  /** When this morning's forecast run finished (ISO), for "Updated at" under the factors. */
  updatedAt?: string | null;
  fallbackCenter: [number, number];
  listTopStations?: string[];
  entitled: boolean;
  signedIn?: boolean;
  accountState?: AccountState;
  alertsEnabled: boolean;
  checkoutReady: boolean;
  promoReady?: boolean;
  openForecast?: boolean;
  /** Just created a free account: a welcome line with a nudge towards the Pro trial. */
  welcomeFree?: boolean;
  account: ReactNode;
  news: NewsItem[];
  newsEnabled: boolean;
  advisory: { label: string; href: string };
  /** Water Quality Outlooks. null unless NEPTUNE_OUTLOOKS_ENABLED is on. */
  outlooks?: OutlookNetwork | null;
  /** Today vs. yesterday per beach, built server-side in app/[location]/page.tsx. */
  tickerItems?: TickerItem[];
  /**
   * A visitor without an account (at /, or on a shared beach page). They can
   * open beaches and share them, up to SIGNED_OUT_BEACH_LIMIT different ones a
   * day. A free account (AccountGate.tsx) is asked for by: one beach past
   * that, the star and My Beaches, and email alerts. The lock on what is
   * affecting the water goes straight to the sign-up page.
   */
  gated?: boolean;
}) {
  const [gate, setGate] = useState<GateTrigger | null>(null);
  const beachLimit = useSignedOutBeachLimit();
  // A shared link opens its beach regardless, and it counts as one seen.
  useEffect(() => { if (gated && initialBeach) beachLimit.record(initialBeach); }, [gated, initialBeach, beachLimit]);
  const [alertsRevision, setAlertsRevision] = useState(0);
  // "home" is the landing page: a search and the beaches near the reader. The
  // map opens from a search, zoomed to the place searched.
  const [view, setView] = useState<View>(initialView);
  const [searchedCity, setSearchedCity] = useState<{ city: CoastalCity; focus: MapFocus } | null>(null);
  // "View on map" from a beach page: the map opens on that beach.
  const [beachFocus, setBeachFocus] = useState<MapFocus | null>(null);
  // Expand map: the map panel fills the screen until the reader closes it.
  const [mapExpanded, setMapExpanded] = useState(false);
  // Nothing opens by itself: a new Pro member lands on the homepage like
  // everyone else, with a welcome line (below) instead of a beach picked for them.
  const [selected, setSelected] = useState<string | null>(initialBeach);
  // Outlooks (flag-gated). An outlook page is keyed by beach site and station.
  const [selectedOutlook, setSelectedOutlook] = useState<{ siteId: string; code: string } | null>(null);
  const [layer, setLayer] = useState<Layer>("all");
  const outlookIndex = useMemo(() => {
    const byCode = new globalThis.Map<string, { site: BeachSite; station: SiteStation }>();
    const sites = new globalThis.Map<string, BeachSite>();
    for (const site of outlooks?.sites ?? []) {
      sites.set(site.id, site);
      for (const station of site.stations) byCode.set(station.station.code, { site, station });
    }
    // One pin per outlook station, including outlook stations at beaches that
    // also have a forecast station (those forecast stations keep their own
    // coloured pins). The list still groups by beach; a beach is listed as an
    // outlook unless one of its forecasts is actually on the board today.
    const outlookSites = outlookListSites(outlooks, new globalThis.Set(beaches.map((b) => b.code)));
    const pins: OutlookPin[] = (outlooks?.sites ?? []).flatMap((site) => site.stations
      .filter((st) => st.kind === "outlook" && Number.isFinite(st.station.latitude) && Number.isFinite(st.station.longitude))
      .map((st) => ({ id: st.station.code, siteId: site.id, name: st.station.name, siteName: site.name, latitude: st.station.latitude, longitude: st.station.longitude })));
    return { byCode, sites, outlookSites, pins, counties: registryCounties(outlooks) };
  }, [outlooks, beaches]);
  const activeOutlookSite = selectedOutlook ? outlookIndex.sites.get(selectedOutlook.siteId) : undefined;
  const activeOutlookStation = activeOutlookSite?.stations.find((st): st is OutlookStation => st.kind === "outlook" && st.station.code === selectedOutlook?.code);
  useEffect(() => {
    // access: "free" covers both free accounts and signed-out visitors;
    // signed_in tells them apart (false: no account, behind the sign-up wall).
    posthog.capture("water_quality_dashboard_viewed", {board_location:"California", region:"southbay", access: entitled ? "pro" : "free", signed_in: signedIn});
    if (openForecast && entitled) posthog.capture("pro_activation_dashboard_opened", {board_location:"California"});
  }, [entitled, openForecast, signedIn]);
  // After a free sign-up: a welcome line with the way to the Pro trial. New Pro
  // members get no banner; the homepage is enough.
  // Arrived on a beach's own address (a shared link): the same beach_viewed
  // event a click sends, with the link as its entry point.
  useEffect(() => {
    const beach = initialBeach ? beaches.find((b) => b.code === initialBeach) : undefined;
    if (beach) posthog.capture("beach_viewed", { board_location: "California", ...beachProperties(beach, "southbay"), entry_point: "link", signed_in: signedIn });
    // Once, for the page as it was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [welcome, setWelcome] = useState<"free" | null>(welcomeFree ? "free" : null);
  useEffect(() => {
    if (!welcomeFree && !(openForecast && entitled)) return;
    if (welcomeFree) posthog.capture("free_account_created", { board_location: "California" });
    // Off the address bar, so a reload or a shared link doesn't welcome again.
    const url = new URL(window.location.href);
    url.searchParams.delete("welcome");
    url.searchParams.delete("pro");
    window.history.replaceState(window.history.state, "", url);
  }, [welcomeFree, openForecast, entitled]);
  // The last link that sent the reader to the Pro card. Cleared whenever the
  // page changes under them, so a stale click is never credited later.
  const [proMoment, setProMoment] = useState<CtaLocation | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const beachNavigation = useRef<HTMLDivElement>(null);
  const active = beaches.find((beach) => beach.code === selected);
  const ordered = [...beaches].sort((a, b) => b.latitude - a.latitude || a.name.localeCompare(b.name));
  const countyStations: [string, string[]][] = [
    ["Los Angeles County", ["DPH 002B", "DHS103", "DHS104", "SMB-3-5", "SMB-3-6", "DPH 122", "SMB-2-10", "SMB-2-11", "SMB-2-13", "DHS112B", "DHS113", "DHS114", "DHS115", "DHS116", "SMB-7-9"]],
    ["Orange County", ORANGE_COUNTY_STATIONS],
    ["San Mateo County", ["Francis State Beach"]],
    ["Santa Cruz County", ["O490"]],
    ["San Luis Obispo County", ["PB5"]],
    ["Santa Barbara County", ["WP0000037"]],
    ["Ventura County", ["13000"]],
    ["San Diego County", ["CSD_S8"]],
  ];
  // Stations released through the registry (outside the lists above) go under
  // their registry county; see groupByCounty.
  const countyGroups = groupByCounty(ordered, countyStations, outlookIndex.counties);
  const countyOf = new globalThis.Map(countyGroups.flatMap((group) => group.county === "Other beaches" ? [] : group.beaches.map((beach) => [beach.code, group.county] as const)));
  // The official advisory for the beach on screen: its county's environmental
  // health agency (lib/advisories.ts), or the state page if the county is
  // unknown.
  const activeAdvisory = active ? advisoryForCounty(countyOf.get(active.code)) : activeOutlookSite ? advisoryForCounty(activeOutlookSite.county) : advisory;
  const focusHeading = () => requestAnimationFrame(() => {
    heading.current?.focus({ preventScroll: true });
    (beachNavigation.current ?? heading.current)?.scrollIntoView({ block: "start" });
  });
  const openBeach = (code: string) => {
    if (gated && code !== selected && !beachLimit.allow(code)) { setGate("limit"); return; }
    setMapExpanded(false);
    setSelected(code);
    setSelectedOutlook(null);
    setProMoment(null);
    const beach = beaches.find((b) => b.code === code);
    if (beach) posthog.capture("beach_viewed", { board_location: "California", ...beachProperties(beach, "southbay"), entry_point: view });
    focusHeading();
  };
  const openOutlook = (siteId: string, code?: string) => {
    if (gated && !beachLimit.allow(code ?? siteId)) { setGate("limit"); return; }
    setMapExpanded(false);
    const site = outlookIndex.sites.get(siteId);
    const station = site?.stations.find((st) => st.kind === "outlook" && (!code || st.station.code === code));
    if (!site || !station) return;
    setSelected(null);
    setSelectedOutlook({ siteId, code: station.station.code });
    setProMoment(null);
    focusHeading();
  };
  // North/south arrows step through every pin on the map, forecast beaches and
  // outlook stations alike, so they work the same on both kinds of page.
  const navPlaces = useMemo(() => {
    const places = [
      ...beaches.map((b) => ({ code: b.code, name: b.name, latitude: b.latitude, longitude: b.longitude })),
      ...outlookIndex.pins.map((p) => ({ code: p.id, name: p.name, latitude: p.latitude, longitude: p.longitude })),
    ];
    // Several stations can share a beach name (Venice City Beach has seven);
    // add the station code so "South: Venice City Beach" never points at itself.
    const count = new globalThis.Map<string, number>();
    for (const p of places) count.set(p.name, (count.get(p.name) ?? 0) + 1);
    return places.map((p) => (count.get(p.name) ?? 0) > 1 ? { ...p, name: `${p.name} (${p.code})` } : p);
  }, [beaches, outlookIndex]);
  const openPlace = (code: string) => {
    if (beaches.some((b) => b.code === code)) { openBeach(code); return; }
    const pin = outlookIndex.pins.find((p) => p.id === code);
    if (pin) openOutlook(pin.siteId, pin.id);
  };
  const currentPlace = navPlaces.find((p) => p.code === (active?.code ?? activeOutlookStation?.station.code));
  const mapBeaches = outlooks && layer === "outlooks" ? NO_BEACHES : beaches;
  const mapPins = outlooks && layer !== "forecasts" ? outlookIndex.pins : NO_PINS;
  const showForecastRows = !outlooks || layer !== "outlooks";
  const showOutlookRows = !!outlooks && layer !== "forecasts";
  const inDetail = !!active || !!activeOutlookStation;
  // List rows per county: forecast beaches (existing) plus, with outlooks on,
  // outlook-only beaches. The filter can hide either kind.
  const listGroups = (() => {
    const outlookByCounty: Record<string, BeachSite[]> = {};
    if (showOutlookRows) for (const site of outlookIndex.outlookSites) (outlookByCounty[`${site.county} County`] ??= []).push(site);
    const groups = countyGroups.map((g) => ({ county: g.county, beaches: showForecastRows ? g.beaches : [], outlookSites: [] as BeachSite[] }));
    for (const [county, sites] of Object.entries(outlookByCounty)) {
      const g = groups.find((x) => x.county === county) ?? (groups.push({ county, beaches: [], outlookSites: [] }), groups[groups.length - 1]);
      g.outlookSites = sites;
    }
    return groups.map((g) => ({ ...g, count: g.beaches.length + g.outlookSites.length })).filter((g) => g.count > 0);
  })();
  const switchView = (next: typeof view) => { if (gated && next === "saved") { setGate("saved"); return; } setView(next); setSearchedCity(null); setBeachFocus(null); setSelected(null); setSelectedOutlook(null); setProMoment(null); posthog.capture("dashboard_view_selected", { board_location: "California", region: "southbay", view: next }); };
  // A free reader who wants more than one beach in My Beaches: to the Pro
  // card. A beach page and My Beaches have it; an outlook page does not, so
  // that goes to My Beaches first.
  const goPro = () => {
    posthog.capture("pro_interest_clicked", { board_location: "California", cta_location: "my_beaches", feature: "saved_beaches", page_context: inDetail ? "beach_page" : view });
    const scroll = () => document.getElementById("sandbox-pro")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (document.getElementById("sandbox-pro")) { setProMoment("my_beaches"); scroll(); return; }
    switchView("saved");
    setProMoment("my_beaches");
    requestAnimationFrame(() => requestAnimationFrame(scroll));
  };
  // A searched city opens the map on it. A new object each time, so searching
  // the same city again re-centres a map the reader has since moved.
  const openCity = (city: CoastalCity) => {
    posthog.capture("city_searched", { board_location: "California", city: city.name, county: city.county, from_view: view });
    setSearchedCity({ city, focus: { latitude: city.latitude, longitude: city.longitude, zoom: city.zoom ?? DEFAULT_CITY_ZOOM } });
    setBeachFocus(null);
    setView("map");
    setSelected(null);
    setSelectedOutlook(null);
    setProMoment(null);
    setMapExpanded(false);
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };
  // From a beach page to the full map, centred on that beach.
  const openBeachOnMap = (beach: BeachData) => {
    posthog.capture("beach_map_opened", { board_location: "California", beach_code: beach.code, beach_name: beach.name });
    setBeachFocus({ latitude: beach.latitude, longitude: beach.longitude, zoom: 16 });
    setSearchedCity(null);
    setView("map");
    setSelected(null);
    setSelectedOutlook(null);
    setProMoment(null);
    setMapExpanded(false);
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };
  // The browser's back and forward buttons step between screens (home, map,
  // a beach) instead of leaving the site: each screen change adds a history
  // entry carrying what is on screen, and going back puts that back. A beach
  // page has its own address, /california/beach/<slug>, so it can be shared;
  // every other screen is at the app's own address (/ for a signed-out
  // visitor, who would be sent there from /california anyway). The query
  // string (UTM tags) stays.
  const nav: NavState = { view, selected, outlook: selectedOutlook, city: searchedCity?.city.name ?? null, beachFocus };
  const navKey = JSON.stringify(nav);
  const lastNavKey = useRef<string | null>(null);
  const slugs = useMemo(() => beachSlugs(beaches), [beaches]);
  useEffect(() => {
    const entry = JSON.parse(navKey) as NavState;
    const slug = entry.selected ? slugs.get(entry.selected) : undefined;
    const url = `${slug ? `${BEACH_PATH}${slug}` : gated ? "/" : "/california"}${window.location.search}`;
    if (lastNavKey.current === null) window.history.replaceState({ ...window.history.state, neptuneNav: entry }, "", url);
    else if (lastNavKey.current !== navKey) window.history.pushState({ ...window.history.state, neptuneNav: entry }, "", url);
    lastNavKey.current = navKey;
  }, [navKey, slugs, gated]);
  useEffect(() => {
    const restore = (event: PopStateEvent) => {
      const entry = (event.state as { neptuneNav?: NavState } | null)?.neptuneNav;
      if (!entry) return;
      // Mark it as already in history, so the effect above does not push it again.
      lastNavKey.current = JSON.stringify(entry);
      const city = entry.city ? COASTAL_CITIES.find((c) => c.name === entry.city) : undefined;
      setView(entry.view);
      setSelected(entry.selected);
      setSelectedOutlook(entry.outlook);
      setSearchedCity(city ? { city, focus: { latitude: city.latitude, longitude: city.longitude, zoom: city.zoom ?? DEFAULT_CITY_ZOOM } } : null);
      setBeachFocus(entry.beachFocus);
      setProMoment(null);
      setMapExpanded(false);
      requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  const alertSignupRef = useRef<CaliforniaAlertSignupHandle>(null);
  // Where "near you" is measured from: shared by the nearby list and the
  // phone map's nearest-beach card.
  const beachOrigin = useBeachOrigin(fallbackCenter);
  useEffect(() => {
    if (!mapExpanded) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMapExpanded(false); };
    const unlock = lockPageScroll();
    document.addEventListener("keydown", close);
    return () => { unlock(); document.removeEventListener("keydown", close); };
  }, [mapExpanded]);
  // Only a location the reader shared gets the blue dot; the IP guess can be
  // miles off.
  const { latitude: userLatitude, longitude: userLongitude, source: originSource } = beachOrigin.origin;
  const userLocation = useMemo<[number, number] | null>(() => originSource === "device" ? [userLatitude, userLongitude] : null, [originSource, userLatitude, userLongitude]);
  // Without an account, the alert button asks for one (the gate promises alerts).
  const alertSignup = alertsEnabled && view !== "news" && gated ? (
    <section className={alertStyles.signup}><button type="button" className={s.primary} onClick={() => setGate("alerts")}>{active ? "Email me when this beach has elevated bacteria levels" : "Email me when my beach has elevated bacteria levels"}</button></section>
  ) : alertsEnabled && view !== "news" ? <CaliforniaAlertSignup ref={alertSignupRef} key={active?.code ?? view} beaches={beaches.map(b => ({code:b.code,name:b.name}))} beach={active?.code} pro={entitled} onSaved={() => setAlertsRevision(value => value + 1)} source={active ? "california_beach" : `california_${view}`} /> : null;

  // The landing view: a sidebar of cards on the left, the map filling the
  // right. Only the map view before a beach is opened; the list, a beach page
  // and News keep the single-column layout.
  const splitLanding = view === "map" && !inDetail && beaches.length > 0;
  const homeLanding = view === "home" && !inDetail && beaches.length > 0;
  const savedLanding = view === "saved" && !inDetail;
  const searchProps = { beaches, counties: countyOf, outlookSites: outlookIndex.outlookSites, onSelectBeach: openBeach, onSelectOutlook: (siteId: string) => openOutlook(siteId), onSelectCity: openCity };
  const onMapBeach = openBeach;
  const onMapOutlook = (siteId: string, code?: string) => openOutlook(siteId, code);
  const viewToggle = (
    <nav className={s.mapViewToggle} aria-label="Dashboard views">
      <button aria-current={view === "map" ? "page" : undefined} onClick={() => switchView("map")}><Map size={14} /> Map</button>
      <button aria-current={view === "list" ? "page" : undefined} onClick={() => switchView("list")}><List size={14} /> List</button>
    </nav>
  );
  const outlookLegend = outlooks && !active && !activeOutlookStation ? (
    <div className={`${o.legend} ${o.root}`}>
      <div className={o.filter} role="group" aria-label="Show beaches">
        {(["all", "forecasts", "outlooks"] as const).map((value) => <button key={value} type="button" aria-pressed={layer === value} onClick={() => setLayer(value)}>{value === "all" ? "All beaches" : value === "forecasts" ? "Forecasts" : "Outlooks"}</button>)}
      </div>
      <span><span className={o.legendPills} aria-hidden="true"><i style={{ background: "#2d8a4e" }} /><i style={{ background: "#D5C82E" }} /><i style={{ background: "#EF9F27" }} /><i style={{ background: "#cc3333" }} /></span>Bacteria forecast: today&apos;s predicted risk</span>
      <span><span className={o.ring} aria-hidden="true" />Water Quality Outlook: environmental conditions only, no bacteria prediction</span>
    </div>
  ) : null;

  return (
    <main className={`${s.root} ${montserrat.variable}`}>
      <TrustWelcome />
      {gated && <AccountGate trigger={gate} onClose={() => setGate(null)} alertsEnabled={alertsEnabled} />}
      <CheckoutReturnTracker returnedTo="app" />

      <header className={`${s.header} ${splitLanding || homeLanding || savedLanding ? s.headerWide : ""} ${inDetail ? s.headerFull : ""}`}>
        {/* The homepage header carries the short name; the sub-pages keep the
            Project Neptune wordmark. */}
        <a href="https://projectneptune.co" aria-label="Neptune home" className={s.brand}><NeptuneMark className={s.brandMark} /><span>NEPTUNE</span></a>
        {/* The homepage has its own, bigger search; a second one here would compete. */}
        <div className={s.headerSearch}>
          {!homeLanding && <BeachSearch {...searchProps} />}
        </div>
        <div className={s.account}>{!entitled && <a className={s.headerPro} href="#sandbox-pro" onClick={() => {
          setProMoment("header_get_pro");
          posthog.capture("pro_interest_clicked", {
            board_location: "California",
            cta_location: "header_get_pro",
            page_context: active ? "beach_page" : view,
            ...(active ? beachProperties(active, "southbay") : {}),
          });
        }}>Get Pro</a>}{/* A board with an account slot puts the avatar (with Account in its
            menu) there; without one, the plain avatar. */}{signedIn && !account && <UserButton />}<SandboxMenu account={account} /></div>
      </header>
      {(splitLanding || homeLanding) && <RiskTicker items={tickerItems} onSelect={openBeach} />}
      {welcome === "free" && (
        <div className={s.welcome} role="status">
          <p><strong>Your free account is ready.</strong> Today’s forecast for every beach is yours. Want the next 3 days too? <a href="#sandbox-pro" onClick={() => { setWelcome(null); setProMoment("welcome_banner"); }}>Try Pro free for {PRO_TRIAL_DAYS} days</a></p>
          <button type="button" aria-label="Dismiss" onClick={() => setWelcome(null)}><X size={18} aria-hidden="true" /></button>
        </div>
      )}
      {homeLanding && (
        <section className={s.home} aria-label="Find your beach">
          <div className={s.homeHero}>
            <HeroBackdrop />
            <h1 ref={heading} tabIndex={-1} className={s.homeTitle}>Check your beach’s water quality.</h1>
            <div className={s.homeSearch}><BeachSearch {...searchProps} hero /></div>
            <div className={s.homeChips}>
              <button type="button" onClick={() => switchView("map")}><Map size={18} aria-hidden="true" /> Explore the map</button>
            </div>
          </div>
          <div className={s.homeBody}>
            <div className={s.homeNearby}>
              <NearbyBeaches beaches={beaches} location={beachOrigin} counties={countyOf} onSelect={openBeach} forecastDate={predictionDate ?? undefined} />
            </div>
            <section className={s.homeRequest} aria-label="Request a beach">
              <div>
                <h2>Don’t see your beach?</h2>
              </div>
              <Link href="/california/request-beach">Request your beach <ArrowRight size={18} aria-hidden="true" /></Link>
            </section>
          </div>
        </section>
      )}
      {savedLanding && (
        <MyBeaches beaches={beaches} counties={countyOf} sites={outlookIndex.sites} onSelect={openBeach} onSelectOutlook={(siteId, code) => openOutlook(siteId, code)} onSearch={() => switchView("home")} pro={entitled} onGetPro={goPro}>
          {/* A Pro member's email alerts live with their beaches, on My Beaches only. */}
          {entitled && alertsEnabled && <SandboxYourNeptune key={alertsRevision} location="california" beaches={beaches.map((b) => ({ code: b.code, name: b.name }))} />}
        </MyBeaches>
      )}
      {splitLanding && (
        <div className={s.split}>
          <aside className={s.sidebar}>
            {/* Three separate blocks so a phone can put the map between the
                title and the list (see the max-width: 900px rules). */}
            <div className={`${s.card} ${s.cardPlain} ${s.sidebarIntro}`}>
              {searchedCity ? <>
                <h1 ref={heading} tabIndex={-1} className={s.cardTitle}>{searchedCity.city.name}</h1>
                <p className={s.cardLead}>Today’s bacteria forecast for the beaches around {searchedCity.city.name}, {searchedCity.city.county}.</p>
              </> : <>
                <h1 ref={heading} tabIndex={-1} className={`${s.cardTitle} ${s.oneLineTitle}`}>How’s the water quality?</h1>
                <p className={s.cardLead}>Neptune is the Air Quality Index of the ocean. Daily bacteria forecasts for your beach.</p>
              </>}
            </div>
            <div className={s.sidebarNearby}>
              <NearbyBeaches beaches={beaches} location={beachOrigin} counties={countyOf} onSelect={openBeach} place={searchedCity?.city ?? null} featureFirst outlookSites={outlookIndex.outlookSites} onSelectOutlook={(siteId, code) => openOutlook(siteId, code)} />
            </div>
            {/* The same block as on the Search tab. */}
            <section className={`${s.homeRequest} ${s.sidebarRequest}`} aria-label="Request a beach">
              <div>
                <h2>Don’t see your beach?</h2>
              </div>
              <Link href="/california/request-beach">Request your beach <ArrowRight size={18} aria-hidden="true" /></Link>
            </section>
          </aside>
          <section id="beach-map" className={`${s.mapPanel} ${mapExpanded ? s.mapExpanded : ""}`} aria-label="Beach map">
            <OverviewMapClient locateNearby labelMinZoom={11} beaches={mapBeaches} fallbackCenter={fallbackCenter} binaryVerdict={false} markerStyle="ring" tapHint onSelect={onMapBeach} outlookPins={mapPins} onSelectOutlook={onMapOutlook} onLocated={beachOrigin.setDevice} cooperativeGestures={!mapExpanded} trackpadPinchZoom userLocation={userLocation} focus={searchedCity?.focus ?? beachFocus} viewKey="california" />
            {/* Phones only: the search floats on the top of the map (beside the
                map's locate button). */}
            {/* Under the map's Center on me button, in the same style. Fills the
                screen; Esc or the same button brings it back. Expanded, there is
                no page left to scroll, so one finger moves the map again
                (cooperativeGestures is off). */}
            <button type="button" className={s.mapExpand} onClick={() => setMapExpanded((v) => !v)} aria-pressed={mapExpanded} aria-label={mapExpanded ? "Exit full-screen map" : "Expand map"} title={mapExpanded ? "Exit full-screen map" : "Expand map"}>
              {mapExpanded ? <Minimize2 size={20} aria-hidden="true" /> : <Maximize2 size={20} aria-hidden="true" />}
            </button>
            <div className={s.mapSearch}>
              <BeachSearch {...searchProps} />
            </div>
          </section>
        </div>
      )}
      {/* On the landing view the Pro comparison follows straight on from the
          map, at the same width, as part of the page rather than a new section. */}
      {(splitLanding || homeLanding || savedLanding) && !entitled && (
        <div className={s.splitFollow}>
          <SandboxProOffer compact signedIn={signedIn} promoReady={promoReady} checkoutReady={checkoutReady} alertsEnabled={alertsEnabled} ctaLocation={proMoment ?? "california_bottom"} pageContext={view} />
        </div>
      )}
      <div className={`${s.content} ${inDetail ? s.contentWide : ""}`}>
        {accountState?.kind === "lapsed" && accountState.endedAt && <ProLapsedNotice endedAt={accountState.endedAt} promo={accountState.promo} onInterest={() => setProMoment("lapsed_notice")} properties={{ page_context: active ? "beach_page" : view, ...(active ? beachProperties(active, "southbay") : {}) }} />}
        {/* Not on a beach page: there the beach itself is the heading. */}
        {splitLanding || homeLanding || savedLanding || inDetail ? null : (view === "map" || view === "list") ? (
          <section className={s.mapIntroduction} aria-label="Beach water quality forecast">
            <h1>Beach water quality.<br /><span>Predicted like the weather.</span></h1>
            <p className={s.mapDescription}>Find your beach. Read the risk. Make your next beach day more informed.</p>
            <div className={s.mapHeadingRow}>
              <div>
                <h2 ref={heading} tabIndex={-1}>Today’s bacteria risk at your beach</h2>
                {predictionDate && <time className={s.mapPredictionDate} dateTime={predictionDate}>{formatMonthDayYear(predictionDate)}</time>}
              </div>
              {viewToggle}
            </div>
            {outlookLegend}
          </section>
        ) : <>
        <div className={s.masthead}>
          <div><p className={s.eyebrow}><Waves size={16} /> Daily water-quality</p><h1>Neptune Index</h1><p className={s.intro}>Know what you&apos;re going into.</p></div>
          <div className={s.dateline}><span>Daily forecast</span><strong>{predictionDate ? formatMonthDayYear(predictionDate) : "Awaiting readings"}</strong></div>
        </div>
        <div className={s.toolbar}>
          <nav aria-label="Dashboard views" className={s.tabs}>
            <button onClick={() => switchView("list")}><List size={17} /> Beaches</button>
            <button onClick={() => switchView("map")}><Map size={17} /> Map</button>
            {newsEnabled && <button aria-current={!active && view === "news" ? "page" : undefined} onClick={() => switchView("news")}>News</button>}
          </nav>
          <div className={s.mobileDateline}>
            <span>Daily forecast</span>
            {predictionDate ? <time dateTime={predictionDate}>{new Date(`${predictionDate}T12:00:00Z`).toLocaleDateString("en-US", {month:"short", day:"numeric", year:"numeric", timeZone:"UTC"})}</time> : <span>Awaiting readings</span>}
          </div>
        </div>
        </>}
        {!entitled && !inDetail && view === "list" && (
          <aside className={s.proBanner} aria-label="Join Neptune Pro">
            <div><strong>Checking the water should be as easy as checking the weather.</strong><p>3-day forecasts and email alerts.</p></div>
            <a href="#sandbox-pro" onClick={() => setProMoment("list_banner")}>Join Neptune Pro <ArrowRight size={16} aria-hidden="true" /></a>
          </aside>
        )}
        {activeOutlookSite && activeOutlookStation ? (
          <>
            <div className={s.beachNav}>
              {/* North and South share this bar at every width. */}
              {currentPlace && <div className={s.navNeighbors}><BeachNeighborNav beach={currentPlace} beaches={navPlaces} onSelect={openPlace} /></div>}
            </div>
            <div ref={beachNavigation} className={s.beachNavigation}>
            </div>
            <div className={o.headingRow}>
              <StarButton starKey={outlookStar(activeOutlookSite.id, activeOutlookStation.station.code)} name={activeOutlookSite.name} pro={entitled} onGetPro={goPro} onLocked={gated ? () => setGate("saved") : undefined} />
              <h2 ref={heading} tabIndex={-1} className={s.beachHeading}>{activeOutlookSite.name}{activeOutlookSite.multiStation && activeOutlookStation.station.name !== activeOutlookSite.name ? ` · ${activeOutlookStation.station.name}` : ""}</h2>
              <span className={o.comingSoonPill}>Forecast coming soon</span>
            </div>
            <OutlookDetail key={activeOutlookStation.station.code} site={activeOutlookSite} station={activeOutlookStation} stale={outlooks?.stale ?? false} generatedAt={outlooks?.generatedAt ?? null} forecastBeaches={beaches} onSelectForecast={openBeach} />
          </>
        ) : active ? (
          <>
            <div className={s.beachNav}>
              <div className={s.navNeighbors}><BeachNeighborNav beach={currentPlace ?? active} beaches={navPlaces} onSelect={openPlace} /></div>
              <label><span className={s.srOnly}>Choose a beach</span><select value={active.code} onChange={(event) => openBeach(event.target.value)}>{ordered.map((beach) => <option key={beach.code} value={beach.code}>{beach.name}</option>)}</select></label>
            </div>
            <div ref={beachNavigation} className={s.beachNavigation}>
            </div>
            {/* The name, then the county. */}
            <div className={s.beachTitleRow}>
              <StarButton starKey={forecastStar(active.code)} name={active.name} pro={entitled} onGetPro={goPro} onLocked={gated ? () => setGate("saved") : undefined} />
              <h2 ref={heading} tabIndex={-1} className={s.beachHeading}>{active.name}</h2>
            </div>
            <p className={s.beachSub}>{countyOf.get(active.code) ? `${countyOf.get(active.code)}, California · ` : ""}{new Date(`${active.predictionDate}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}</p>
            {/* The page's actions, as a row of chips under the name: alerts,
                share, and the full map. */}
            <div className={s.beachActions}>
              {alertsEnabled && (gated
                ? <button type="button" className={s.beachAction} onClick={() => setGate("alerts")} title="Email me when this beach has elevated bacteria levels"><Bell size={16} aria-hidden="true" /><span data-wide>Get alerts</span><span data-narrow>Alerts</span></button>
                : <CaliforniaAlertSignup key={active.code} actionClassName={s.beachAction} beaches={beaches.map(b => ({code:b.code,name:b.name}))} beach={active.code} pro={entitled} onSaved={() => setAlertsRevision(value => value + 1)} source="california_beach" />)}
              {slugs.get(active.code) && <ShareBeachButton beach={active} path={`${BEACH_PATH}${slugs.get(active.code)}`} signedIn={signedIn} className={s.beachAction} />}
              {Number.isFinite(active.latitude) && Number.isFinite(active.longitude) && <button type="button" className={s.beachAction} onClick={() => openBeachOnMap(active)}><MapPin size={16} aria-hidden="true" /><span data-wide>View on map</span><span data-narrow>Map</span></button>}
            </div>
            <SandboxBeachDetail key={active.code} beach={active} beaches={beaches} onSelect={openBeach} onOpenMap={() => openBeachOnMap(active)} onProMoment={() => setProMoment("beach_forecast_lock")} advisory={activeAdvisory} updatedAt={updatedAt} onLockedFactors={gated ? (action) => posthog.capture("account_gate_clicked", { board_location: "California", gate_trigger: "factors", gate_action: action }) : undefined} />
          </>
        ) : savedLanding ? null : beaches.length === 0 ? (
          <div className={s.empty}><h2>No readings published yet.</h2><p>The daily forecast will appear here when it is available.</p></div>
        ) : splitLanding || homeLanding || savedLanding ? null : view === "news" ? <NewsTab items={news} /> : (
          <section className={s.overview}>
            {view !== "map" && <>
            <div className={s.sectionHeading}><h2 ref={heading} tabIndex={-1}>Today’s water quality</h2><span>{outlooks ? listGroups.reduce((total, group) => total + group.count, 0) : beaches.length} beaches</span></div>
            <p className={s.supporting}>Click a beach for more information.{alertsEnabled && <> <button type="button" className={s.emailAlertLink} onClick={() => gated ? setGate("alerts") : alertSignupRef.current?.open()}>Get email alerts</button></>}</p>
            </>}
            {view === "map" ? <div id="beach-map" className={s.map}><OverviewMapClient locateNearby labelMinZoom={11} beaches={mapBeaches} fallbackCenter={fallbackCenter} binaryVerdict={false} markerStyle="ring" tapHint onSelect={onMapBeach} outlookPins={mapPins} onSelectOutlook={onMapOutlook} /></div> : (
              <div className={s.countyGroups}>{listGroups.map((group) => <section key={group.county} aria-label={group.county}><h3 className={s.countyHeading}>{group.county}<span>{group.count} {group.count === 1 ? "beach" : "beaches"}</span></h3><ul className={s.beaches}>{group.outlookSites.map((site) => { const lead = site.stations.find((st) => st.kind === "outlook"); return <li key={site.id}><button onClick={() => openOutlook(site.id)}><span className={s.beachName}>{site.name}{lead?.outlook && <span className={o.listHeadline}>{lead.outlook.headline}</span>}</span><span className={o.listChip}><span className={o.ring} aria-hidden="true" />Outlook</span><ChevronRight size={18} aria-hidden="true" /></button></li>; })}{group.beaches.map((beach) => <li key={beach.code}><button onClick={() => openBeach(beach.code)}><span className={s.beachName}>{beach.name}</span><span className={`${s.band} ${s.listReading} ${bandClass(beach.status)}`}><span className={s.listBandLabel}><span className={s.dot} />{STATUS_BAND[beach.status].short}</span></span><ChevronRight size={18} aria-hidden="true" /></button></li>)}</ul></section>)}</div>
            )}
            {view === "map" && <div className={s.mapRequest}><Link href="/california/request-beach">Request your beach <ArrowRight size={16} aria-hidden="true" /></Link></div>}

          </section>
        )}
        {!inDetail && view !== "map" && view !== "home" && view !== "saved" && alertSignup}
        {!entitled && !activeOutlookStation && !splitLanding && !homeLanding && !savedLanding && <SandboxProOffer signedIn={signedIn} promoReady={promoReady} checkoutReady={checkoutReady} alertsEnabled={alertsEnabled} ctaLocation={proMoment ?? "california_bottom"} pageContext={active ? "beach_page" : view} beach={active} compact={inDetail} />}
        {!inDetail && view === "map" && !splitLanding && alertSignup && <div className={s.guideAlert}>{alertSignup}</div>}
      </div>
      <footer className={s.footer}><p>Know what you’re getting into. Enjoy the ocean.</p><small>Forecasts are estimates based on environmental data. For official beach advisories, check your local or state public health agency.</small><SandboxSupportLinks /></footer>
      {/* The app's three tabs, fixed to the bottom of a phone screen. A beach
          page keeps the tab it was opened from lit; tapping a tab leaves it. */}
      {!mapExpanded && (
        <nav className={s.tabBar} aria-label="Main">
          <button type="button" aria-current={view === "home" ? "page" : undefined} onClick={() => switchView("home")}><Search size={22} aria-hidden="true" /><span>Search</span></button>
          <button type="button" aria-current={view === "map" ? "page" : undefined} onClick={() => switchView("map")}><Map size={22} aria-hidden="true" /><span>Map</span></button>
          <button type="button" aria-current={view === "saved" ? "page" : undefined} onClick={() => switchView("saved")}><Star size={22} aria-hidden="true" /><span>My Beaches</span></button>
        </nav>
      )}
    </main>
  );
}
