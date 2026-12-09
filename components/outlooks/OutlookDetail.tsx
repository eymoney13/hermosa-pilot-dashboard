"use client";

import { ArrowRight } from "lucide-react";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import type { BeachSite, OutlookStation } from "@/lib/outlooks/types";
import { bandClass } from "../sandbox/SandboxBeachDetail";
import s from "../sandbox/SandboxDashboard.module.css";
import o from "./Outlooks.module.css";
import RequestForecast from "./RequestForecast";
import {
  AdvisoryLinks,
  DataAttribution,
  LabHistory,
  PastYearBelowLimit,
  LatestSample,
  OutlookPanel,
} from "./OutlookParts";

function milesBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

/**
 * The outlook beach page. It takes an OutlookStation, which by type has no
 * prediction fields, so nothing here can show a bacteria risk for this beach.
 * The only risk colours on the page belong to the nearby FORECAST beaches,
 * which are labelled as such.
 */
export default function OutlookDetail({ site, station, stale, generatedAt, forecastBeaches, onSelectForecast }: {
  site: BeachSite;
  station: OutlookStation;
  stale: boolean;
  generatedAt: string | null;
  forecastBeaches: BeachData[];
  onSelectForecast: (code: string) => void;
}) {
  const nearby = forecastBeaches
    .filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude))
    .map((b) => ({ beach: b, miles: milesBetween(station.station, b) }))
    .sort((a, b) => a.miles - b.miles)
    .slice(0, 3);
  return (
    // Desktop: two columns of about equal height. The outlook on the left with
    // the forecast box beside it, so "no bacteria forecast yet" is seen without
    // scrolling; then nearby forecasts and advisories left, samples right; the
    // fine print across the bottom. Below 1100px one column, in the order of
    // the slot classes (Outlooks.module.css).
    <div className={`${s.detail} ${o.root} ${o.outlookDetail}`}>
      <div className={o.outlookMain}>
        <div className={o.slotPanel}>
          <OutlookPanel outlook={station.outlook} stale={stale} generatedAt={generatedAt}>
            <LatestSample lab={station.labs[0]} />
            <PastYearBelowLimit year={station.labYear} />
          </OutlookPanel>
        </div>

        {nearby.length > 0 && (
          <section className={`${s.nearbySection} ${o.slotNearby}`} aria-label="Nearby beaches with bacteria forecasts">
            <h3>Nearby beaches with bacteria forecasts</h3>
            <ul className={s.beaches}>
              {nearby.map(({ beach, miles }) => (
                <li key={beach.code}>
                  <button onClick={() => onSelectForecast(beach.code)}>
                    <span className={s.neighborInfo}>
                      <span className={s.beachName}>{beach.name}</span>
                      <span className={s.neighborMeta}>{miles.toFixed(1)} mi away · daily bacteria forecast</span>
                    </span>
                    <span className={`${s.band} ${s.listReading} ${bandClass(beach.status)}`}><span>{STATUS_BAND[beach.status].short} risk</span></span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className={o.slotAdvisory}><AdvisoryLinks county={site.county} /></div>
      </div>

      <div className={o.outlookSide}>
        {/* The same box on every outlook page, including outlook stations at
            beaches where another station has a forecast. */}
        <section className={`${o.section} ${o.forecastBox} ${o.slotForecast}`} aria-label="Bacteria forecasting">
          <h3>Bacteria Forecasting</h3>
          <strong>Forecast not yet available.</strong>
          <p>
            Neptune currently monitors the environmental conditions affecting water quality at this beach. We&apos;re
            working to expand our bacteria forecasting technology to more locations.
          </p>
          <p>
            <b>Want a bacteria forecast at this beach?</b> Request one. The more requests a beach gets, the higher it
            moves on our list of beaches to forecast next.
          </p>
          <RequestForecast stationCode={station.station.code} siteId={site.id} beachName={site.name} />
        </section>

        <div className={o.slotLabs}><LabHistory labs={station.labs} /></div>
      </div>

      <div className={o.slotFinePrint}>
        <p className={o.disclaimer}>{station.outlook?.disclaimer || "Water Quality Outlooks describe environmental conditions that may influence bacteria levels. They do not predict or measure current bacteria concentrations. Always follow official beach advisories."}</p>
        <DataAttribution />
      </div>
    </div>
  );
}

