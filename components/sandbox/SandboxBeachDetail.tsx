"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import posthog from "posthog-js";
import { ArrowLeft, ArrowRight, ArrowUpRight, Lock, Maximize2 } from "lucide-react";
import Link from "next/link";
import { formatMonthDayYear, neptuneIndex, PIN_COLOR, PIN_TEXT, STATUS_BAND, STATUS_LABEL, statusFromIndex, type BeachData, type Status } from "@/lib/data";
import { buildWindowCells } from "@/lib/window";
import { haversineScore } from "@/lib/geo";
import SpillNotice from "./SpillNotice";
import { riskSummary } from "./riskTone";
import { beachProperties, type LockedFeature } from "@/lib/analytics";
import WhyPrediction from "../WhyPrediction";
import ForecastAccuracy from "../ForecastAccuracy";
import BeachLocationMap from "../BeachLocationMapClient";
import s from "./SandboxDashboard.module.css";

export const bandLabel = (status: Status) => STATUS_LABEL[status];
export const bandClass = (status: Status) => status === "Good" ? s.low : status === "Moderate" ? s.moderate : status === "Sensitive" ? s.sensitive : s.high;

export function dateLabel(iso: string, weekday = false) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", ...(weekday ? { weekday: "long" as const } : { month: "short" as const, day: "numeric" as const }),
  });
}

/** The ISO date `days` either side of `iso`. */
function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "Wed", for a locked day's card. */
export function shortWeekday(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
}

const distanceScore = haversineScore;

// The ten steps of the Neptune Index, drawn under the reading.
const INDEX_STEPS = Array.from({ length: 10 }, (_, i) => i + 1);

// What a locked forecast card shows under its blur: placeholder readings, the
// same for every beach, so the shape of a card is there without any real value.
const LOCKED_DECOYS: [number, string][] = [[3, "Good"], [5, "Moderate"], [2, "Good"], [4, "Moderate"]];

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
  // The Pro forecast row: yesterday, then the next three days. Yesterday comes
  // from pastDays, which the paywall locks for free readers exactly as it
  // locks the forecast (lib/paywall.ts), so it is a placeholder for them too.
  const yesterdayDate = shiftDate(beach.predictionDate, -1);
  const yesterday = beach.pastDays.find((past) => past.date === yesterdayDate);
  const forecasts = [...(yesterday ? [yesterday] : []), ...beach.forecast.filter((day) => day.date > beach.predictionDate).slice(0, 3)];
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
  const index = neptuneIndex(day.probability);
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
    {/* The reading: a tile holding the Neptune Index in its band colour, the
        band and what it means beside it, the ten steps of the index under
        them, then the percentage and the advisory link in one line. Colour
        sits only on the tile and the steps; the words stay in ink. */}
    <section className={`${s.predictionHero} ${s.indexHero}`} aria-label="Selected forecast">
      <div className={s.futureHead}><h2>Neptune Index</h2></div>
      <div className={s.indexTop}>
        <div className={s.indexTile} style={{ background: PIN_COLOR[day.status], color: PIN_TEXT[day.status] }} aria-hidden="true">
          <strong>{index}</strong><span>of 10</span>
        </div>
        <div className={s.indexText}>
          <p className={s.indexEyebrow}>{isToday ? "Today" : day.date === yesterdayDate ? "Yesterday" : `${dateLabel(day.date, true)}, ${dateLabel(day.date)}`}</p>
          <h3><span className={s.srOnly}>Neptune Index {index} of 10: </span>{STATUS_LABEL[day.status]}</h3>
          <p className={s.indexSummary}>{explanation}</p>
        </div>
      </div>
      <div className={s.indexScale} aria-hidden="true">
        <div className={s.indexSteps}>
          {INDEX_STEPS.map((n) => <span key={n} className={n === index ? s.indexStepOn : undefined} style={{ background: PIN_COLOR[statusFromIndex(n)], opacity: n <= index ? 1 : 0.28 }} />)}
        </div>
        <div className={s.indexBands}><span>Good</span><span>Moderate</span><span>Caution</span><span>Unhealthy</span></div>
      </div>
      <div className={s.indexFoot}>
        <span>{pct}% chance of unsafe bacteria{spillClosure ? " · raised by a reported sewage spill" : ""}</span>
        <a href={advisory.href} target="_blank" rel="noopener noreferrer" title={advisory.label}>Advisories <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
      {reliability}
    </section>

    <section className={s.futureSection} aria-label="Yesterday and the next three days">
      {!isToday && <button type="button" className={s.todayButton} onClick={() => setSelectedDate(today.date)}><ArrowLeft size={18} aria-hidden="true" />Back to today</button>}
      {forecasts.length > 0 ? <>
        <div className={s.futureHead}>
          <h3>Pro forecast</h3>
          <span>{yesterday ? "Yesterday + next 3 days" : "Next 3 days"}</span>
        </div>
        <div ref={forecastRow} className={s.futureDays} style={{ gridTemplateColumns: `repeat(${forecasts.length}, minmax(0, 1fr))` }}>{forecasts.map((forecast, i) => forecast.locked ? (
          // A locked day: the card a Pro reader gets, its reading blurred. The
          // blurred figures are fixed stand-ins (LOCKED_DECOYS), never this
          // day's values, which the paywall has already withheld.
          <a href="#sandbox-pro" onClick={() => lockedClicked("three_day_forecast", forecast.date)} key={forecast.date} className={`${s.futureDay} ${s.futureLocked}`} aria-label={`${formatMonthDayYear(forecast.date)}: access forecast with Neptune Pro`}>
            <Lock className={s.futureLockIcon} size={12} aria-hidden="true" />
            <span className={s.futureDayName}>{forecast.date === yesterdayDate ? "Yesterday" : shortWeekday(forecast.date)}</span>
            <span className={s.futureDate}>{dateLabel(forecast.date)}</span>
            <strong className={`${s.futureIndex} ${s.futureBlur}`} aria-hidden="true"><b>{LOCKED_DECOYS[i % LOCKED_DECOYS.length][0]}</b><span>{LOCKED_DECOYS[i % LOCKED_DECOYS.length][1]}</span></strong>
          </a>
        ) : (
          <button key={forecast.date} type="button" className={`${s.futureDay} ${bandClass(forecast.status)}`} onClick={() => setSelectedDate(forecast.date)} aria-pressed={day.date === forecast.date} aria-label={`${formatMonthDayYear(forecast.date)}: ${bandLabel(forecast.status)}`}>
            <span className={s.futureDayName}>{forecast.date === yesterdayDate ? "Yesterday" : shortWeekday(forecast.date)}</span>
            <span className={s.futureDate}>{dateLabel(forecast.date)}</span>
            <strong className={s.futureIndex}><b>{neptuneIndex(forecast.probability)}</b><span>{STATUS_BAND[forecast.status].short}</span></strong>
          </button>
        ))}</div>
        {forecasts.some((forecast) => forecast.locked) && <a className={s.futureUnlockButton} href="#sandbox-pro" onClick={() => lockedClicked("three_day_forecast", forecasts.find((forecast) => forecast.locked)!.date, "forecast_unlock")}>Access the Pro forecast <ArrowRight size={18} aria-hidden="true" /></a>}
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
      {nearby.length > 0 && <ul className={s.beaches}>{nearby.map((neighbor) => <li key={neighbor.code}><button onClick={() => onSelect(neighbor.code)}><span className={s.neighborInfo}><span className={s.beachName}>{neighbor.name}</span><span className={s.neighborMeta}>{(3958.8 * 2 * Math.asin(Math.sqrt(Math.min(1, distanceScore(beach, neighbor))))).toFixed(1)} mi away · {neighbor.probability < beach.probability ? "Lower" : neighbor.probability > beach.probability ? "Higher" : "Same"} predicted risk</span></span><span className={`${s.band} ${s.listReading} ${bandClass(neighbor.status)}`}><span>{neighbor.status === "Sensitive" ? "Caution" : STATUS_BAND[neighbor.status].short}</span></span><ArrowRight size={16} aria-hidden="true" /></button></li>)}</ul>}
    </section>}
    {/* Past prediction accuracy, after the beaches around it. */}
    <div className={s.slotAccuracy}><ForecastAccuracy accuracy={beach.accuracy} hidePercent={false} showOverallPercent /></div>
    </div>
  </div>;
}
