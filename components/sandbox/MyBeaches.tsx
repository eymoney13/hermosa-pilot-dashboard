"use client";

import { Search, Star } from "lucide-react";
import posthog from "posthog-js";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import type { BeachSite } from "@/lib/outlooks/types";
import { riskPercent, riskTone } from "./riskTone";
import { parseStar, useStarredBeaches } from "./useStarredBeaches";
import n from "./NearbyBeaches.module.css";
import s from "./MyBeaches.module.css";

/** The star on a beach page: adds the beach to My Beaches, or takes it off. */
export function StarButton({ starKey, name }: { starKey: string; name: string }) {
  const { starred, toggle } = useStarredBeaches();
  const on = starred.includes(starKey);
  return (
    <button
      type="button"
      className={s.star}
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from My Beaches` : `Add ${name} to My Beaches`}
      onClick={() => {
        const now = toggle(starKey);
        posthog.capture(now ? "beach_starred" : "beach_unstarred", { board_location: "California", star_key: starKey, beach_name: name });
      }}
    >
      <Star size={18} aria-hidden="true" />
      <span>{on ? "Saved" : "Save"}</span>
    </button>
  );
}

/**
 * The My Beaches tab: every starred beach with today's reading, in the order
 * they were starred. Stars for beaches no longer on the board are skipped.
 */
export default function MyBeaches({ beaches, counties, sites, onSelect, onSelectOutlook, onSearch }: {
  beaches: BeachData[];
  counties: ReadonlyMap<string, string>;
  /** Outlook beaches by site id; empty while outlooks are off. */
  sites: ReadonlyMap<string, BeachSite>;
  onSelect: (code: string) => void;
  onSelectOutlook: (siteId: string, code: string) => void;
  onSearch: () => void;
}) {
  const { starred, toggle } = useStarredBeaches();
  type Row = { key: string; beach: BeachData } | { key: string; site: BeachSite; code: string };
  const rows = starred.flatMap((key): Row[] => {
    const star = parseStar(key);
    if (star?.kind === "forecast") {
      const beach = beaches.find((b) => b.code === star.code);
      return beach ? [{ key, beach }] : [];
    }
    if (star?.kind === "outlook") {
      const site = sites.get(star.siteId);
      return site?.stations.some((st) => st.kind === "outlook" && st.station.code === star.code) ? [{ key, site, code: star.code }] : [];
    }
    return [];
  });

  return (
    <section className={s.root} aria-labelledby="my-beaches-title">
      <h1 id="my-beaches-title" tabIndex={-1} className={s.title}>My Beaches</h1>
      {rows.length === 0 ? (
        <div className={s.empty}>
          <span className={s.emptyIcon} aria-hidden="true"><Star size={26} /></span>
          <h2>No beaches saved yet</h2>
          <p>Tap the <strong>Save</strong> star on any beach and it will show up here, with today’s reading, every time you open Neptune.</p>
          <button type="button" className={s.emptyButton} onClick={onSearch}><Search size={17} aria-hidden="true" /> Find a beach</button>
        </div>
      ) : (
        <ul className={`${n.list} ${s.list}`}>
          {rows.map((row) => {
            const remove = (
              <button type="button" className={s.unstar} aria-label={`Remove ${"beach" in row ? row.beach.name : row.site.name} from My Beaches`} onClick={() => {
                toggle(row.key);
                posthog.capture("beach_unstarred", { board_location: "California", star_key: row.key, from: "my_beaches" });
              }}>
                <Star size={18} aria-hidden="true" />
              </button>
            );
            if ("site" in row) {
              const { site, code } = row;
              return (
                <li key={row.key} className={s.item}>
                  <button type="button" onClick={() => onSelectOutlook(site.id, code)}>
                    <span className={n.outlookBadge} aria-hidden="true"><i /></span>
                    <span className={n.info}>
                      <span className={n.name}>{site.name}</span>
                      <span className={n.meta}>{site.stations.length > 1 ? `Station ${code} · ` : ""}{site.county ? `${site.county} County` : ""}</span>
                    </span>
                    <span className={n.outlookTag}>Outlook</span>
                  </button>
                  {remove}
                </li>
              );
            }
            const { beach } = row;
            const county = counties.get(beach.code);
            return (
              <li key={row.key} className={s.item}>
                <button type="button" className={n[riskTone(beach.status)]} onClick={() => onSelect(beach.code)}>
                  <span className={n.badge} aria-hidden="true">{riskPercent(beach.probability)}%</span>
                  <span className={n.info}>
                    <span className={n.name}>{beach.name}</span>
                    <span className={n.meta}>{county ?? "California"}{beach.spill && <> · <span className={n.spill}>{beach.spill.tier === "closure" ? "Sewage spill" : "Spill nearby"}</span></>}</span>
                  </span>
                  <span className={n.risk}>{STATUS_BAND[beach.status].short} risk</span>
                </button>
                {remove}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
