"use client";

import { ChevronRight } from "lucide-react";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import { riskPercent, riskTone } from "./riskTone";
import { formatMiles, useNearestBeaches, type Origin } from "./useBeachOrigin";
import type { TickerItem } from "./RiskTicker";
import s from "./NearestBeachCard.module.css";

/**
 * The single forecast beach nearest the reader, laid over the bottom of the
 * map on phones. Today's percentage leads; yesterday's figure appears only
 * where the ticker already makes it public.
 */
export default function NearestBeachCard({ beaches, origin, yesterday, onSelect }: {
  beaches: BeachData[];
  origin: Origin;
  /** Today vs. yesterday, keyed by station code (from the ticker data). */
  yesterday: ReadonlyMap<string, TickerItem>;
  onSelect: (code: string) => void;
}) {
  const [nearest] = useNearestBeaches(beaches, origin, 1);
  if (!nearest) return null;
  const { beach, miles } = nearest;
  const today = riskPercent(beach.probability);
  const before = yesterday.get(beach.code);
  const diff = before ? before.today - before.yesterday : 0;
  const lead = origin.source === "default" ? "Nearest beach" : "Nearest you";

  return (
    <button type="button" className={`${s.card} ${s[riskTone(beach.status)]}`} onClick={() => onSelect(beach.code)}>
      <span className={s.percent}>{today}%</span>
      <span className={s.info}>
        <span className={s.lead}>{lead} · {formatMiles(miles)}</span>
        <span className={s.name}>{beach.name}</span>
        <span className={s.status}>
          <span className={s.risk}>{STATUS_BAND[beach.status].short} risk</span>
          {beach.spill && <span className={s.spill}> · {beach.spill.tier === "closure" ? "Sewage spill" : "Spill nearby"}</span>}
          {before && (Math.abs(diff) < 1
            ? <span className={s.change}> · no change</span>
            : <span className={s.change}> · <span className={diff > 0 ? s.up : s.down} aria-hidden="true">{diff > 0 ? "▲" : "▼"}</span><span className={s.srOnly}>{diff > 0 ? "up" : "down"}</span> from {before.yesterday}%</span>)}
        </span>
      </span>
      <ChevronRight size={20} className={s.chevron} aria-hidden="true" />
    </button>
  );
}
