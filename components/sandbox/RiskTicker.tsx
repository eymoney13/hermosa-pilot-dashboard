"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { Pause, Play } from "lucide-react";
import type { Status } from "@/lib/data";
import { riskTone } from "./riskTone";
import s from "./RiskTicker.module.css";

// `status` is today's band, the same one the beach page and map colour by, so
// the ticker's colour can never disagree with them.
export type TickerItem = { code: string; name: string; today: number; yesterday: number; status: Status };

// Seconds per item for one full loop, so a longer list scrolls at the same
// reading speed rather than faster.
const SECONDS_PER_ITEM = 9;

function Change({ item }: { item: TickerItem }) {
  const diff = item.today - item.yesterday;
  if (Math.abs(diff) < 1) return <span className={s.same}><span aria-hidden="true">—</span> no change</span>;
  const up = diff > 0;
  return (
    <span className={up ? s.up : s.down}>
      <span aria-hidden="true">{up ? "▲" : "▼"}</span>
      <span className={s.srOnly}>{up ? "up" : "down"}</span> from {item.yesterday}%
    </span>
  );
}

/**
 * A strip under the header scrolling through each beach's risk today against
 * yesterday. Biggest movers first. Pauses on hover, on keyboard focus and from
 * the button, and stands still for anyone who asked for reduced motion.
 */
export default function RiskTicker({ items, onSelect }: { items: TickerItem[]; onSelect: (code: string) => void }) {
  const [paused, setPaused] = useState(false);
  const ordered = useMemo(
    () => [...items].sort((a, b) => Math.abs(b.today - b.yesterday) - Math.abs(a.today - a.yesterday) || a.name.localeCompare(b.name)),
    [items],
  );
  if (!ordered.length) return null;

  const renderItems = (copy: boolean) => ordered.map((item) => (
    <li key={`${copy ? "b" : "a"}-${item.code}`}>
      <button type="button" tabIndex={copy ? -1 : undefined} onClick={() => onSelect(item.code)}>
        <span className={s.name}>{item.name}</span>
        <span className={`${s.today} ${s[riskTone(item.status)]}`}>{item.today}%</span>
        <Change item={item} />
      </button>
    </li>
  ));

  return (
    <section className={s.root} aria-label="Bacteria risk today compared with yesterday">
      <span className={s.label}>Today</span>
      <div className={s.viewport} data-paused={paused || undefined}>
        <div className={s.track} style={{ "--duration": `${ordered.length * SECONDS_PER_ITEM}s` } as CSSProperties}>
          <ul>{renderItems(false)}</ul>
          {/* The second copy makes the loop seamless; assistive tech and the
              tab order only see the first. */}
          <ul aria-hidden="true">{renderItems(true)}</ul>
        </div>
      </div>
      <button type="button" className={s.pause} aria-pressed={paused} aria-label={paused ? "Play ticker" : "Pause ticker"} onClick={() => setPaused((p) => !p)}>
        {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
      </button>
    </section>
  );
}
