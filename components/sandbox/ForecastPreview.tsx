import { RISK_TIERS, STATUS_BAND, STATUS_COLOR, type BeachData } from "@/lib/data";
import { buildWindowCells } from "@/lib/window";
import { riskSummary } from "./riskTone";
import { bandClass, dateLabel, scalePosition, SCALE_GRADIENT, SCALE_TICKS, shortWeekday, TIER_ABBR, TIER_SHORT } from "./SandboxBeachDetail";
import NeptuneMark from "./NeptuneMark";
import s from "./SandboxDashboard.module.css";

/**
 * A beach page's forecast card, still: today's risk with its scale, then the
 * next three days, exactly as the app draws them (SandboxBeachDetail), minus
 * the taps. `locked` blurs each day's reading so only its day and date can
 * be read, as a free reader would see them; otherwise the readings, as on Pro.
 */
export default function ForecastPreview({ beach, locked }: { beach: BeachData; locked: boolean }) {
  const today = buildWindowCells(beach).find((cell) => cell.type === "today")!.day;
  const forecasts = beach.forecast.filter((day) => day.date > beach.predictionDate).slice(0, 3);
  const pct = Math.round(Math.max(0, Math.min(1, today.probability)) * 100);
  return (
    <div className={`${s.forecastPreview} ${bandClass(today.status)}`}>
      <section className={`${s.predictionHero} ${bandClass(today.status)}`} aria-label="Today’s forecast">
        <div className={s.predictionHeader}><p className={s.eyebrow}>Today’s risk</p></div>
        <div className={s.heroReading}>
          <h3>{STATUS_BAND[today.status].short} risk</h3>
          <div className={s.heroProbability}><strong>{pct}%</strong><span>chance of unsafe<br />bacteria levels</span></div>
        </div>
        <p className={s.predictionExplanation}>{riskSummary(today.status)}</p>
        <div className={s.predictionNote}>
          <div className={s.scaleBar} aria-hidden="true">
            <div className={s.scaleTrack} style={{ background: SCALE_GRADIENT }} />
            <div className={s.scaleMarker} style={{ left: `${scalePosition(today.probability)}%` }}>
              <NeptuneMark className={s.scaleMarkerLogo} />
            </div>
          </div>
          <div className={s.scaleRuler} aria-hidden="true">
            {SCALE_TICKS.map((tick, i) => <span key={tick} className={s.scaleTick} style={{ left: `${i * 25}%` }}>{tick}</span>)}
            {RISK_TIERS.map((tier, i) => <span key={tier.range} className={s.scaleName} style={{ left: `${i * 25 + 12.5}%`, color: tier.textColor }}><span className={s.scaleNameFull}>{TIER_SHORT[i]}</span><span className={s.scaleNameAbbr}>{TIER_ABBR[i]}</span></span>)}
          </div>
        </div>
      </section>
      {forecasts.length > 0 && (
        <section className={s.futureSection} aria-label="Next three days">
          <div className={s.futureDays}>{forecasts.map((day) => (
            // Free shows the same day as Pro in grey with the reading blurred:
            // only the day and date stay legible, and no colour hints at the risk.
            <div key={day.date} className={`${s.futureDay} ${s.futureLocked} ${locked ? s.futureBlurred : `${s.futureOpen} ${bandClass(day.status)}`}`}
              aria-label={`${dateLabel(day.date, true)}: ${locked ? "locked, Neptune Pro" : `${STATUS_BAND[day.status].short} risk`}`}>
              <span className={s.futureLockedTop}>
                <span className={s.futureLockedDay}>{shortWeekday(day.date)}</span>
                <span className={s.futureDate}>{dateLabel(day.date)}</span>
              </span>
              <strong className={s.futureOpenRisk} aria-hidden={locked || undefined}><span className={s.futureOpenFull}>{STATUS_BAND[day.status].short}</span><span className={s.futureOpenAbbr}>{STATUS_BAND[day.status].abbr}</span></strong>
              <i className={s.futureLockedBar} style={locked ? undefined : { background: STATUS_COLOR[day.status] }} aria-hidden="true" />
            </div>
          ))}</div>
        </section>
      )}
    </div>
  );
}
