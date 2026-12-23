"use client";

import { ChevronRight } from "lucide-react";
import {
  neptuneIndex,
  STATUS_BAND,
  STATUS_BAND_TEXT,
  STATUS_LABEL,
  VERDICT_AS_STATUS,
  type BeachData,
} from "@/lib/data";
import { VERDICT_CELL_COLOR, VERDICT_CELL_TEXT } from "@/lib/window";
import BoardHeading from "./BoardHeading";

// Every beach on one screen: the name on the left, today's call on the right,
// one beach per row. The map answers "which of these is near me"; this answers
// "how does the coast look today", which the map cannot show without making the
// reader hover thirteen pins one at a time.
//
// Today only. The card is where a beach's week lives, and repeating the whole
// strip on every row turned this into a second, smaller version of the card
// rather than the glance it is meant to be.

const TIER_CELL_COLOR: Record<BeachData["status"], string> = {
  Good: "#97C459",
  Moderate: "#D5C82E",
  Sensitive: "#EF9F27",
  Unhealthy: "#E24B4A",
};

export default function BeachList({
  beaches,
  locationLabel,
  binaryVerdict,
  onSelect,
}: {
  beaches: BeachData[];
  locationLabel: string;
  // Boards whose model publishes its own Safe/Unsafe call read Good/Poor here,
  // and show no number, exactly as the card and map do.
  binaryVerdict: boolean;
  /** Unused since the Neptune Index replaced the percentage; kept so callers needn't change. */
  hidePercent?: boolean;
  onSelect: (code: string) => void;
}) {
  if (beaches.length === 0) return null;

  // Every row is the same day, so the date belongs once at the head of the
  // column rather than repeated thirteen times. It also says which day the
  // readings are for without the reader having to look back up at the page
  // header, which scrolls away once the list is more than a screen long.
  const date = beaches[0].predictionDate;

  return (
    <section className="mx-auto w-full max-w-3xl px-6 sm:px-10 py-8">
      {/* Title, then what and when, then the table. The place and the date used
          to sit at opposite ends of the block, one as a 3xl heading and the
          other as 11px grey pinned to the right margin, which read as two
          unrelated fragments above a list. They are one caption: this board,
          this day. Shared with the Map tab, which shows the same readings. */}
      <div className="pb-4">
        <BoardHeading
          locationLabel={locationLabel}
          date={date}
          binaryVerdict={binaryVerdict}
        />
      </div>

      {/* Column headers, on the same widths the rows use. Without them the
          reading column is a stack of coloured chips a reader has to decode
          from the colours alone; with them the list reads as a table, which is
          what it is. */}
      <div className="flex items-center gap-3 border-b border-gray-200 pb-2 text-[11px] font-medium uppercase tracking-wider text-gray-400">
        <span className="min-w-0 flex-1">Beach</span>
        <span className="w-20 shrink-0 text-center">
          {binaryVerdict ? "Forecast" : "Index"}
        </span>
        {/* Matches the chevron each row ends with, so the two columns above
            line up with what is under them. */}
        <span className="w-4 shrink-0" aria-hidden="true" />
      </div>

      <ul className="divide-y divide-gray-100">
        {beaches.map((beach) => {
          const verdict = binaryVerdict ? beach.verdict : null;
          const index = neptuneIndex(beach.probability);
          const status = verdict ? VERDICT_AS_STATUS[verdict] : beach.status;
          const pctText = String(index);
          // A binary board's cell is the verdict alone; it publishes no
          // percentage to stack anything under.
          const label =
            verdict ?? `${pctText}, ${STATUS_LABEL[beach.status]}`;

          return (
            <li key={beach.code}>
              {/* The whole row is the target, not just the name: a reader aiming
                  at a beach should not have to hit the text exactly.

                  active: alongside hover: on purpose, and the first active:
                  variant in this codebase. Tailwind v4 compiles hover: to
                  @media (hover: hover), so on a touch screen the hover rule
                  never fires and a tap got no response at all. active: is not
                  gated that way, so it is what gives a finger any feedback. */}
              <button
                type="button"
                onClick={() => onSelect(beach.code)}
                aria-label={`${beach.name}: ${label}`}
                className="group flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-gray-50 active:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                {/* No truncation. The name is the row's whole identity, and a
                    clipped one ("Constitution Beach - East Bos...") is the one
                    thing this view cannot afford to get wrong. It wraps on a
                    narrow screen instead, and the reading beside it is fixed
                    width so the column edge stays straight either way. */}
                <span className="min-w-0 flex-1 text-sm text-gray-900">
                  {beach.name}
                </span>

                {/* The word leads and the number supports it. Scanning a list
                    of thirteen beaches, "Moderate" is the answer and 37% is the
                    working behind it, so the word takes the larger type and the
                    top line. Stacked rather than side by side because the
                    column is 80px wide and the two together read as one
                    reading, not two columns to compare across rows.

                    The word takes the same colour treatment as the card's day
                    cells, which draw the same word on the same fill. */}
                <span
                  aria-hidden="true"
                  className={`flex w-20 shrink-0 flex-col items-center justify-center rounded-sm ${
                    verdict ? "h-7" : "h-10"
                  }`}
                  style={{
                    backgroundColor: verdict
                      ? VERDICT_CELL_COLOR[verdict]
                      : TIER_CELL_COLOR[status],
                    color: verdict
                      ? VERDICT_CELL_TEXT[verdict]
                      : STATUS_BAND_TEXT[status],
                  }}
                >
                  {verdict ? (
                    <span className="text-[11px] font-semibold">{verdict}</span>
                  ) : (
                    <>
                      <span className="text-xs font-semibold leading-none">
                        {STATUS_BAND[status].short}
                      </span>
                      <span className="mt-0.5 text-[10px] font-medium leading-none tabular-nums">
                        {pctText}
                      </span>
                    </>
                  )}
                </span>

                {/* The row leads somewhere, and on a touch screen nothing else
                    says so: hover is unavailable and a pressed state only
                    answers after the reader has already decided the list is
                    static. The muted grey at rest is what does that work; the
                    teal is a desktop nicety.

                    group-active as well as group-hover for the same reason as
                    the row background above - group-hover is hover-gated too,
                    so on its own the chevron would never react to a finger.

                    aria-hidden because the row's aria-label already carries the
                    beach and its reading; a screen reader gains nothing from
                    hearing an icon as well. */}
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-gray-300 transition-colors group-hover:text-[#2C8487] group-active:text-[#2C8487]"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
