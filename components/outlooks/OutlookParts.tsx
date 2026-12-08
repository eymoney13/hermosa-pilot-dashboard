"use client";

import { useId, useState, type ReactNode } from "react";
import { ArrowUpRight, Info } from "lucide-react";
import type {
  LabResult,
  LabYear,
  OutlookInfluence,
  StationOutlook,
} from "@/lib/outlooks/types";
import { sampleLevel } from "@/lib/outlooks/parse";
import o from "./Outlooks.module.css";

/** County advisory pages (D4). Neptune does not ingest live closures or advisories. */
export const ADVISORY_LINKS: Record<string, { label: string; href: string }> = {
  "Los Angeles": {
    label: "LA County Public Health beach advisories",
    href: "http://publichealth.lacounty.gov/phcommon/public/media/mediapubOdisplay.cfm",
  },
  Orange: { label: "OC Beach Info (Orange County closures and advisories)", href: "https://ocbeachinfo.com/" },
};

export function formatDay(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
  });
}

/** "10/26/2026", the way the Latest Samples table reads. */
function formatSampleDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", month: "2-digit", day: "2-digit", year: "numeric",
  });
}

export function formatUpdated(iso: string | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
}

export function InfluenceList({ influences }: { influences: OutlookInfluence[] }) {
  if (influences.length === 0) return <p className={o.sub}>No environmental measurements are available for today.</p>;
  return (
    <ul className={o.influences}>
      {influences.map((i) => <InfluenceRow key={i.key} i={i} />)}
    </ul>
  );
}

/** What MPN means and where the 104 limit comes from, behind the info icon on the sample row. */
function SampleInfo({ id }: { id: string }) {
  return (
    <div id={id} className={o.infoPanel}>
      <p><b>MPN</b> (Most Probable Number) is how labs count Enterococcus, the bacteria used to test beach water. It is the estimated number of bacteria in 100 mL of seawater, about half a cup.</p>
      <p><b>104 MPN is California&apos;s limit</b> for a single sample. A result above it means the water did not meet the state health standard on the day it was taken, and the beach may be posted with a warning.</p>
      <ul className={o.infoScale}>
        <li><span className={o.levelLow}>Low</span> 0–35 MPN</li>
        <li><span className={o.levelModerate}>Moderate</span> 36–103 MPN</li>
        <li><span className={o.levelHigh}>High</span> 104 MPN and above</li>
      </ul>
    </div>
  );
}

function InfluenceRow({ i }: { i: OutlookInfluence }) {
  return (
    <li>
      <span className={o.influenceLabel}>
        {i.label}
        {i.status === "notable" && <span className={`${o.chip} ${o.chipNotable}`}>Notable</span>}
        {i.status === "unavailable" && <span className={`${o.chip} ${o.chipUnavailable}`}>Unavailable</span>}
      </span>
      <span className={o.influenceValue}>{i.status === "unavailable" ? "—" : i.display}</span>
      {i.detail && <span className={o.influenceDetail}>{i.detail}</span>}
    </li>
  );
}

/** The beach's latest lab sample, shown in the blue outlook panel: date, then the reading under it. */
export function LatestSample({ lab, now }: { lab: LabResult | undefined; now: number }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const infoId = useId();
  const i = latestSampleInfluence(lab, now);
  return (
    <div className={o.panelSample}>
      <span className={o.influenceLabel}>
        {i.label}
        <button
          type="button"
          className={o.infoButton}
          aria-label="What is MPN and the 104 limit?"
          aria-expanded={infoOpen}
          aria-controls={infoId}
          onClick={() => setInfoOpen((v) => !v)}
        >
          <Info size={15} aria-hidden="true" />
        </button>
        {i.status === "notable" && <span className={`${o.chip} ${o.chipNotable}`}>Notable</span>}
      </span>
      <span className={`${o.panelSampleValue} ${i.value !== null ? levelClass(i.value) : ""}`}>
        {i.status === "unavailable" ? "—" : i.display}
      </span>
      {i.detail && <span className={o.influenceDetail}>{i.detail}</span>}
      {infoOpen && <SampleInfo id={infoId} />}
    </div>
  );
}


/** Green for Low, yellow for Moderate, red for High. */
function levelClass(mpn: number): string {
  const level = sampleLevel(mpn);
  return level === "High" ? o.levelHigh : level === "Moderate" ? o.levelModerate : o.levelLow;
}

function daysAgo(iso: string, now: number): string {
  const days = Math.max(0, Math.floor((now - Date.parse(`${iso}T12:00:00Z`)) / 86_400_000));
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

/**
 * The beach's most recent lab sample as the third influencing factor, worded
 * for a reader rather than a lab: the date, the reading and its level.
 */
export function latestSampleInfluence(lab: LabResult | undefined, now: number): OutlookInfluence {
  const base = { key: "latest_sample", label: "Most recent sample", unit: "", ageDays: null };
  if (!lab) {
    return { ...base, value: null, display: "", status: "unavailable", detail: "No water samples have been tested here in the past two years." };
  }
  return {
    ...base,
    label: `Sample taken ${formatDay(lab.sampleDate)}`,
    value: lab.resultMpn,
    display: `${lab.display} MPN · ${sampleLevel(lab.resultMpn)}`,
    status: sampleLevel(lab.resultMpn) === "High" ? "notable" : "context",
    detail: `The latest sample result at this beach (${daysAgo(lab.sampleDate, now)}).`,
  };
}

/** Under the latest sample: how often this station came back below the 104 MPN limit over the past year. */
export function PastYearBelowLimit({ year }: { year: LabYear | null }) {
  if (!year) {
    return (
      <div className={o.panelSample}>
        <span className={o.influenceLabel}>Past year</span>
        <span className={o.influenceDetail}>No water samples were tested here in the past year.</span>
      </div>
    );
  }
  const pct = Math.round((year.belowLimit / year.samples) * 100);
  return (
    <div className={o.panelSample}>
      <span className={o.influenceLabel}>Past year</span>
      <p className={o.panelStandard}>
        <b>{pct}%</b> of samples collected at this site over the last 12 months meet water quality standards set by
        the California State Water Resources Control Board.
      </p>
      <span className={o.influenceDetail}>{year.belowLimit} of {year.samples} samples.</span>
    </div>
  );
}

/** Today's headline panel. Used on outlook beaches and, compactly, on forecast beaches. */
export function OutlookPanel({ outlook, stale, generatedAt, title = "Water Quality Outlook", children }: {
  outlook: StationOutlook | null;
  stale: boolean;
  generatedAt: string | null;
  title?: string;
  /** Extra content under the explanation (the latest sample on outlook pages). */
  children?: ReactNode;
}) {
  const updated = formatUpdated(outlook?.generatedAt ?? generatedAt);
  return (
    <section className={o.panel} aria-label={title}>
      <div className={o.eyebrowRow}>
        <span className={o.label}><span className={o.ring} aria-hidden="true" />{title}</span>
        {outlook?.inputsDate && <span>Conditions for {formatDay(outlook.inputsDate)}</span>}
      </div>
      {outlook ? <>
        <h3 className={o.headline}>{outlook.headline}</h3>
        <p className={o.explanation}>{outlook.explanation}</p>
      </> : <>
        <h3 className={o.headline}>Environmental data unavailable</h3>
        <p className={o.explanation}>Today&apos;s outlook for this location has not been generated. Historical laboratory results are shown below.</p>
      </>}
      {children}
      {stale && <p className={o.notice}>This outlook has not been updated recently{updated ? ` (last update ${updated})` : ""}. Conditions may have changed.</p>}
      {outlook?.dataStatus === "partial" && <p className={o.notice}>Some measurements were not received today and are marked unavailable below. Missing data is never treated as zero.</p>}
      {updated && !stale && <p className={o.sub}>Updated {updated}</p>}
    </section>
  );
}

export function LabHistory({ labs }: { labs: LabResult[] }) {
  return (
    <section className={o.section} aria-label="Latest samples">
      <h3>Latest Samples</h3>
      {labs.length === 0 ? <p className={o.sub}>No laboratory results in the past two years.</p> : (<>
        <table className={o.labs}>
          <thead><tr><th scope="col">Date</th><th scope="col">Enterococcus</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {labs.map((l, i) => (
              <tr key={`${l.sampleDate}-${i}`}>
                <td>{formatSampleDate(l.sampleDate)}</td>
                <td>{l.display}</td>
                <td className={levelClass(l.resultMpn)}>{sampleLevel(l.resultMpn)} Bacteria</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className={o.labLegend} aria-label="Enterococcus levels">
          <li><i className={o.dotLow} aria-hidden="true" /><b className={o.levelLow}>Low</b> 0–35</li>
          <li><i className={o.dotModerate} aria-hidden="true" /><b className={o.levelModerate}>Moderate</b> 36–103</li>
          <li><i className={o.dotHigh} aria-hidden="true" /><b className={o.levelHigh}>High</b> ≥104</li>
        </ul>
      </>)}
    </section>
  );
}

export function AdvisoryLinks({ county }: { county: string }) {
  const own = ADVISORY_LINKS[county];
  const links = own ? [own] : Object.values(ADVISORY_LINKS);
  return (
    <section className={o.section} aria-label="Official beach advisories">
      <h3>Official beach advisories</h3>
      <p className={o.sub}>
        Neptune does not currently receive live beach closure or advisory information. Always check the official
        source before entering the water; official advisories take precedence over anything shown here.
      </p>
      <div className={o.links}>
        {links.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">{l.label} <ArrowUpRight size={15} aria-hidden="true" /></a>)}
      </div>
    </section>
  );
}

export function DataAttribution() {
  return (
    <p className={o.attribution}>
      Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a>.
      Tides: NOAA CO-OPS. Laboratory results: California Beach Watch (CEDEN).
    </p>
  );
}

