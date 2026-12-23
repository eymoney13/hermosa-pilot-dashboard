"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import posthog from "posthog-js";
import { ArrowLeft, ArrowRight, ArrowUpRight, Lock, Maximize2 } from "lucide-react";
import Link from "next/link";
import { formatMonthDayYear, neptuneIndex, RISK_TIERS, STATUS_BAND, STATUS_LABEL, TIER_LABEL, type BeachData, type Status } from "@/lib/data";
import { buildWindowCells } from "@/lib/window";
import { haversineScore } from "@/lib/geo";
import SpillNotice from "./SpillNotice";
import { riskSummary } from "./riskTone";
import { beachProperties, type LockedFeature } from "@/lib/analytics";
import WhyPrediction from "../WhyPrediction";
import ForecastAccuracy from "../ForecastAccuracy";
import BeachLocationMap from "../BeachLocationMapClient";
import s from "./SandboxDashboard.module.css";
import NeptuneMark from "./NeptuneMark";

export const bandLabel = (status: Status) => STATUS_LABEL[status];
export const bandClass = (status: Status) => status === "Good" ? s.low : status === "Moderate" ? s.moderate : status === "Sensitive" ? s.sensitive : s.high;

export function dateLabel(iso: string, weekday = false) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", ...(weekday ? { weekday: "long" as const } : { month: "short" as const, day: "numeric" as const }),
  });
}

/** "Wed", for a locked day's card. */
export function shortWeekday(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
}

const distanceScore = haversineScore;

// Short names for RISK_TIERS, in the same order.
export const TIER_SHORT = [TIER_LABEL.good.short, TIER_LABEL.moderate.short, TIER_LABEL.sensitive.short, TIER_LABEL.unhealthy.short];
export const TIER_ABBR = [TIER_LABEL.good.abbr, TIER_LABEL.moderate.abbr, TIER_LABEL.sensitive.abbr, TIER_LABEL.unhealthy.abbr];

// The ruler under the bar, in Neptune Index: where each band starts, then 10.
export const SCALE_TICKS = [...RISK_TIERS.map((tier) => Number(tier.indexRange.split("–")[0])), 10];

// The scale bar gives each tier an equal quarter, in the tier's colour, with a
// short blend between neighbours, so the labels can sit evenly beneath it.
export const SCALE_GRADIENT = `linear-gradient(to right, ${RISK_TIERS.map((tier, i) => {
  const start = i * 25 + (i === 0 ? 0 : 3);
  const end = (i + 1) * 25 - (i === RISK_TIERS.length - 1 ? 0 : 3);
  return `${tier.color} ${start}% ${end}%`;
}).join(", ")})`;

// Where a probability sits on that bar: its tier's quarter, then how far
// through the tier's range it is (71% is just under halfway through High).
export function scalePosition(probability: number) {
  const pct = Math.max(0, Math.min(1, probability)) * 100;
  const i = Math.max(0, RISK_TIERS.findIndex((tier) => pct < tier.maxExclusive));
  const low = i === 0 ? 0 : RISK_TIERS[i - 1].maxExclusive;
  const high = Number.isFinite(RISK_TIERS[i].maxExclusive) ? RISK_TIERS[i].maxExclusive : 100;
  return (i + Math.min(1, (pct - low) / (high - low))) * 25;
}

export default function SandboxBeachDetail({ beach, beaches, onSelect, onOpenMap, onProMoment, advisory, alertSignup, reliability, environmental, updatedAt = null, onLockedFactors }: {
  beach: BeachData;
  beaches: BeachData[];
  onSelect: (code: string) => void;
  /** Open the full map centred on this beach. */
  onOpenMap?: () => void;
  // A locked forecast cell was tapped: the reader wanted tomorrow.
  onProMoment?: () => void;
  advisory: { label: string; href: string };
  alertSignup?: ReactNode;
  // Water Quality Outlooks (flag-gated, empty otherwise): the reliability label
  // under the forecast, and today's environmental outlook for this station.
  reliability?: ReactNode;
  environmental?: ReactNode;
  /** When this morning's forecast run finished (ISO). Shown for today and the days ahead, not past days. */
  updatedAt?: string | null;
  /**
   * A visitor without an account: the numbered factors are blurred and not
   * focusable, under a link straight to the free sign-up page (called on
   * click, for tracking). The rest of the panel reads as it does for anyone else.
   */
  onLockedFactors?: (action: "sign_up" | "sign_in") => void;
}) {
  const [selectedDate, setSelectedDate] = useState(beach.predictionDate);
  const today = buildWindowCells(beach).find((cell) => cell.type === "today")!.day;
  const forecasts = beach.forecast.filter((day) => day.date > beach.predictionDate).slice(0, 3);
  const forecastRow = useRef<HTMLDivElement>(null);
  const lockedDates = forecasts.filter((day) => day.locked).map((day) => day.date).join(",");
  useEffect(() => {
    const el = forecastRow.current;
    if (!el || !lockedDates || typeof IntersectionObserver === "undefined") return;
    let captured = false;
    const observer = new IntersectionObserver((entries) => {
      if (captured || !entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 1)) return;
      captured = true;
      posthog.capture("locked_forecast_viewed", {
        board_location: "California",
        ...beachProperties(beach, "southbay"),
        feature: "three_day_forecast",
        locked_day_count: lockedDates.split(",").length,
      });
      observer.disconnect();
    }, { threshold: 1 });
    observer.observe(el);
    return () => observer.disconnect();
    // Count once per beach/forecast, not once per unrelated re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beach.code, beach.predictionDate, lockedDates]);
  // Before onProMoment: the reader asked for this specific thing, which the
  // Pro card events alone cannot say. days_ahead 1 is "tomorrow".
  const lockedClicked = (feature: LockedFeature, date: string, clickLocation = "forecast_day") => {
    posthog.capture("locked_feature_clicked", {
      board_location: "California",
      ...beachProperties(beach, "southbay"),
      feature,
      days_ahead: Math.round((Date.parse(date) - Date.parse(beach.predictionDate)) / 86_400_000),
    });
    posthog.capture("pro_interest_clicked", {
      board_location: "California",
      ...beachProperties(beach, "southbay"),
      feature,
      cta_location: clickLocation,
      page_context: "beach_page",
    });
    onProMoment?.();
  };
  // A locked date is a placeholder and must never be rendered as a reading.
  const day = forecasts.find((candidate) => candidate.date === selectedDate && !candidate.locked) ?? today;
  const isToday = day.date === today.date;
  const pct = Math.round(Math.max(0, Math.min(1, day.probability)) * 100);
  // A spill closure has already raised this day's reading (lib/spills.ts), so
  // the line under it names the spill rather than predicted bacteria.
  const spillClosure = beach.spill?.tier === "closure" && day.drivers?.[0]?.factor === "Sewage spill";
  const explanation = riskSummary(day.status, spillClosure);
  const nearby = Number.isFinite(beach.latitude) && Number.isFinite(beach.longitude)
    ? beaches.filter((candidate) => candidate.code !== beach.code && Number.isFinite(candidate.latitude) && Number.isFinite(candidate.longitude))
      .sort((a, b) => distanceScore(beach, a) - distanceScore(beach, b) || a.code.localeCompare(b.code)).slice(0, 3)
    : [];

  // Two columns on a wide screen (see .detail in the CSS): the reading, the
  // next days, accuracy, alerts and nearby beaches on the left; what is
  // driving the reading (factors, latest lab sample, outlook) on the right.
  // On a phone the slots are re-ordered back to a single column with the
  // explanation straight after the next days.
  return <div className={`${s.detail} ${bandClass(beach.status)}`}>
    <div className={s.detailMain}>
    {beach.spill && <SpillNotice spill={beach.spill} advisory={advisory} />}
    <section className={`${s.predictionHero} ${bandClass(day.status)}`} aria-label="Selected forecast">
      {/* Say which day the reading is for: "Today" for today (its date
          sits beside the county above the card), or the chosen forecast day. */}
      {isToday ? <div className={s.predictionHeader}>
        <p className={s.eyebrow}>Today</p>
      </div> : <div className={s.predictionHeader}>
        <p className={s.eyebrow}>Forecast</p>
        <span>{`${dateLabel(day.date, true)}, ${dateLabel(day.date)}`}</span>
      </div>}
      <div className={s.heroReading}>
        <h3>{STATUS_LABEL[day.status]}</h3>
        <div className={s.heroProbability}><strong>{neptuneIndex(day.probability)}<small>/10</small></strong><span>Neptune<br />Index</span></div>
      </div>
      <p className={s.predictionExplanation}>{explanation}</p>
      <div className={s.predictionNote}>
        <div className={s.scaleBar} aria-hidden="true">
          <div className={s.scaleTrack} style={{ background: SCALE_GRADIENT }} />
          <div className={s.scaleMarker} style={{ left: `${scalePosition(day.probability)}%` }}>
            <NeptuneMark className={s.scaleMarkerLogo} />
          </div>
        </div>
        {/* A ruler right under the bar: where each band starts on the Neptune
            Index (1, 4, 6, 8) and 10, on tick marks at the quarter marks, and
            each band's name halfway between, in the darker shade of its colour. */}
        <div className={s.scaleRuler}>
          {SCALE_TICKS.map((tick, i) => <span key={tick} className={s.scaleTick} style={{ left: `${i * 25}%` }} aria-hidden="true">{tick}</span>)}
          {RISK_TIERS.map((tier, i) => <span key={tier.range} className={s.scaleName} style={{ left: `${i * 25 + 12.5}%`, color: tier.textColor }}><span className={s.srOnly}>Neptune Index {tier.indexRange}: </span><span className={s.scaleNameFull}>{TIER_SHORT[i]}</span><span className={s.scaleNameAbbr} aria-hidden="true">{TIER_ABBR[i]}</span></span>)}
        </div>
        <p>{pct}% chance of unsafe bacteria levels. {spillClosure ? "Raised to Unhealthy because of a reported sewage spill." : "Neptune model prediction."} <a href={advisory.href} target="_blank" rel="noopener noreferrer" title={advisory.label}>Always follow official beach advisories. <ArrowUpRight size={16} aria-hidden="true" /></a></p>
        {reliability}
      </div>
    </section>

    <section className={s.futureSection} aria-label="Next three days">
      {!isToday && <button type="button" className={s.todayButton} onClick={() => setSelectedDate(today.date)}><ArrowLeft size={18} aria-hidden="true" />Back to today</button>}
      {forecasts.length > 0 ? <>
        <div ref={forecastRow} className={s.futureDays}>{forecasts.map((forecast) => forecast.locked ? (
          // A locked day: the card a reader would get, its percentage left
          // blank, so it is plain what unlocking fills in.
          <a href="#sandbox-pro" onClick={() => lockedClicked("three_day_forecast", forecast.date)} key={forecast.date} className={`${s.futureDay} ${s.futureLocked}`} aria-label={`${formatMonthDayYear(forecast.date)}: access forecast with Neptune Pro`}>
            <span className={s.futureLockedTop}>
              <span className={s.futureLockedDay}>{shortWeekday(forecast.date)}</span>
              <span className={s.futureDate}>{dateLabel(forecast.date)}</span>
            </span>
            <strong className={s.futureLockedPct} aria-hidden="true">–</strong>
            <i className={s.futureLockedBar} aria-hidden="true" />
          </a>
        ) : (
          <button key={forecast.date} type="button" className={`${s.futureDay} ${bandClass(forecast.status)}`} onClick={() => setSelectedDate(forecast.date)} aria-pressed={day.date === forecast.date} aria-label={`${formatMonthDayYear(forecast.date)}: ${bandLabel(forecast.status)}`}>
            <span className={s.futureDayName}>{dateLabel(forecast.date, true)}</span>
            <span className={s.futureDate}>{dateLabel(forecast.date)}</span>
            <strong className={s.futureIndex}><b>{neptuneIndex(forecast.probability)}</b><span>{STATUS_BAND[forecast.status].short}</span></strong>
          </button>
        ))}</div>
        {forecasts.some((forecast) => forecast.locked) && <a className={s.futureUnlockButton} href="#sandbox-pro" onClick={() => lockedClicked("three_day_forecast", forecasts.find((forecast) => forecast.locked)!.date, "forecast_unlock")}>Access 3-day forecast <ArrowRight size={18} aria-hidden="true" /></a>}
      </> : <p className={s.supporting}>The next three days’ forecasts are not available yet.</p>}
    </section>

    </div>

    <aside className={s.detailSide} aria-label="What is affecting the water">
    <div className={s.slotWhy}>
    <WhyPrediction
      key={day.date}
      alwaysExpanded
      factors={day.factors ?? []}
      drivers={day.drivers ?? (isToday ? beach.drivers : [])}
      conditions={day.conditions ?? (isToday ? beach.conditions : undefined)}
      lastResult={day.lastResult ?? null}
      daysSinceSample={day.daysSinceSample ?? null}
      predictionDate={day.date}
      accuracy={beach.accuracy}
      hidePercent={false}
      showAccuracy={false}
      updatedAt={day.date >= beach.predictionDate ? updatedAt : null}
      factorsLock={onLockedFactors ? <Link href="/sign-up" prefetch={false} className={s.factorsLockCta} onClick={() => onLockedFactors("sign_up")}><Lock size={16} aria-hidden="true" /><span>Create a free account to see what’s affecting water quality</span><ArrowRight size={17} aria-hidden="true" /></Link> : undefined}
    />
    </div>
    {/* Small, under the latest lab result: the natural next step after
        reading why the water is the way it is. */}
    {alertSignup && <div className={s.slotAlert}>{alertSignup}</div>}
    {environmental && <div className={s.slotEnvironmental}>{environmental}</div>}
    </aside>

    {/* Full width under both columns: the nearby beaches, then past
        prediction accuracy below them. */}
    <div className={s.detailRow}>
    {/* Where the beach is, then the beaches around it. */}
    {(Number.isFinite(beach.latitude) && Number.isFinite(beach.longitude)) && <section className={`${s.nearbySection} ${s.slotNearby}`} aria-labelledby="beach-location-heading">
      <h3 id="beach-location-heading">{nearby.length > 0 ? "Nearby beaches" : "Location"}</h3>
      <div className={s.locationMap}>
        <BeachLocationMap beach={beach} neighbors={nearby} onSelect={onSelect} />
        {onOpenMap && <button type="button" className={s.locationMapOpen} onClick={onOpenMap}><Maximize2 size={14} aria-hidden="true" /> Open in map</button>}
      </div>
      {nearby.length > 0 && <ul className={s.beaches}>{nearby.map((neighbor) => <li key={neighbor.code}><button onClick={() => onSelect(neighbor.code)}><span className={s.neighborInfo}><span className={s.beachName}>{neighbor.name}</span><span className={s.neighborMeta}>{(3958.8 * 2 * Math.asin(Math.sqrt(Math.min(1, distanceScore(beach, neighbor))))).toFixed(1)} mi away · {neighbor.probability < beach.probability ? "Lower" : neighbor.probability > beach.probability ? "Higher" : "Same"} predicted risk</span></span><span className={`${s.band} ${s.listReading} ${bandClass(neighbor.status)}`}><span>{STATUS_BAND[neighbor.status].short}</span></span><ArrowRight size={16} aria-hidden="true" /></button></li>)}</ul>}
    </section>}
    {/* Past prediction accuracy, after the beaches around it. */}
    <div className={s.slotAccuracy}><ForecastAccuracy accuracy={beach.accuracy} hidePercent={false} showOverallPercent /></div>
    </div>
  </div>;
}
