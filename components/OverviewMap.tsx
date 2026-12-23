"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import posthog from "posthog-js";
import { trackMapInteractions } from "@/lib/mapInteractionTracking";
import { LocateFixed, LoaderCircle } from "lucide-react";
import { MapContainer, TileLayer, Marker, useMap } from "react-leaflet";
import { neptuneIndex, PIN_COLOR, PIN_TEXT, STATUS_BAND, VERDICT_AS_STATUS, type BeachData } from "@/lib/data";
import {
  BASEMAP_ATTRIBUTION,
  BASEMAP_MAX_ZOOM,
  BASEMAP_SUBDOMAINS,
  BASEMAP_URL,
} from "@/lib/basemap";
import styles from "./OverviewMap.module.css";

function colorFor(status: BeachData["status"]) {
  return PIN_COLOR[status];
}

// Yellow and orange need a dark number for contrast; the green/red dots take white.
function textColorFor(status: BeachData["status"]) {
  return PIN_TEXT[status];
}

// A pill-shaped marker with today's prediction number inside — the at-a-glance
// read for the whole region. Built as a divIcon so we can render real text
// (CircleMarker is SVG-only and can't hold a centered label).
//
// Binary boards show no number: the marker is a plain coloured dot, and the
// beach name already sits beside it in a permanent tooltip.
// Marker footprints, in px. The band pill is sized to hold "Moderate", the
// longest of the three words, so every pin on a board is the same width and the
// label placement below has one box to avoid rather than one per beach.
const BAND_DOT: [number, number] = [64, 22];
// The band word on a pill: one word each, so all four fit the same pill.
const PIN_BAND: Record<BeachData["status"], string> = {
  Good: "Good",
  Moderate: "Moderate",
  Sensitive: "Sensitive",
  Unhealthy: "Unhealthy",
};
const PLAIN_DOT: [number, number] = [20, 20];
// The "ring" style: a solid dot in the band colour (thin white edge so it
// reads on the basemap) holding today's risk percentage. Sized to fit "100%"
// and no bigger, so the outlook rings beside it stay visible.
const RING_DOT: [number, number] = [32, 32];

export type MarkerStyle = "band" | "ring";

function dotIcon(beach: BeachData, binaryVerdict: boolean, markerStyle: MarkerStyle = "band"): L.DivIcon {
  const verdict = binaryVerdict ? beach.verdict : null;
  const status = verdict ? VERDICT_AS_STATUS[verdict] : beach.status;
  const bg = colorFor(status);
  if (!verdict && markerStyle === "ring") {
    const [w, h] = RING_DOT;
    // The Neptune Index, the same figure the beach page leads with.
    const index = neptuneIndex(beach.probability);
    const fg = textColorFor(status);
    return L.divIcon({
      // Inline styles, like outlookIcon: they travel with the marker and don't
      // depend on the shared global stylesheet being current.
      // A pulsing halo behind the dot marks it as today's live prediction,
      // unlike the static dots other sites use for old lab samples.
      html:
        `<div class="${styles.pulseWrap}">` +
        `<span class="${styles.halo}" style="background:${bg}"></span>` +
        `<div class="nb-overview-ring ${styles.dot}" style="box-sizing:border-box;width:${w}px;height:${h}px;` +
        `border-radius:9999px;border:2px solid #ffffff;background:${bg};color:${fg};` +
        `display:flex;align-items:center;justify-content:center;` +
        `font-family:var(--font-montserrat),system-ui,sans-serif;font-size:${index >= 10 ? 11 : 13}px;font-weight:800;line-height:1;letter-spacing:-0.03em;` +
        `font-variant-numeric:tabular-nums;` +
        `box-shadow:0 1px 3px rgba(0,0,0,0.3);cursor:pointer">${index}</div></div>`,
      className: "nb-overview-icon",
      iconSize: [w, h],
      iconAnchor: [w / 2, h / 2],
    });
  }
  const fg = textColorFor(status);
  // The band, not the number. A pin is read at a glance and from a distance,
  // and "Moderate" answers "should I swim here" without the reader first
  // having to know where 34% falls on a scale whose key is on another tab.
  // The exact figure is still a tap away in the popup.
  const label = verdict ? "" : PIN_BAND[status];
  const [w, h] = verdict ? PLAIN_DOT : BAND_DOT;
  const cls = verdict ? "nb-overview-dot nb-overview-dot--plain" : "nb-overview-dot nb-overview-dot--band";
  const html = `<div class="${cls}" style="background:${bg};color:${fg}">${label}</div>`;
  return L.divIcon({
    html,
    className: "nb-overview-icon",
    iconSize: [w, h],
    iconAnchor: [w / 2, h / 2],
  });
}

/**
 * A Water Quality Outlook beach: environmental conditions only, never a risk.
 * Drawn as a white dot with a purple ring so it reads as secondary to the
 * coloured forecast pills and can never be mistaken for a green/yellow/red reading.
 */
export interface OutlookPin {
  /** Station code: one pin per outlook monitoring station. */
  id: string;
  siteId: string;
  name: string;
  /** The beach's name, for its map label ("Marina del Rey (Mothers' Beach)", not "MDRH-3"). */
  siteName?: string;
  latitude: number;
  longitude: number;
}

const OUTLOOK_DOT: [number, number] = [16, 16];
// Shared empty default: a fresh [] per render would change `points` every
// render and make FitAll re-frame the map under the reader.
const NO_OUTLOOKS: OutlookPin[] = [];
const NO_POINTS: MapPoint[] = [];

function outlookIcon(): L.DivIcon {
  const [w, h] = OUTLOOK_DOT;
  return L.divIcon({
    // Styled inline rather than from globals.css: the global stylesheet is
    // shared with every page and a stale copy of it shipped in the first
    // Preview builds, leaving these pins 0px tall. Inline styles travel with
    // the marker itself.
    html:
      // A white dot with a purple ring, centred in a 16px box so it stays
      // easy to tap. White and purple stand out against both the map and
      // the green/yellow/red forecast pins.
      '<div class="nb-outlook-dot" style="box-sizing:border-box;width:16px;height:16px;' +
      'display:flex;align-items:center;justify-content:center;cursor:pointer">' +
      '<span style="box-sizing:border-box;display:block;width:14px;height:14px;border-radius:9999px;' +
      'background:#fff;border:3px solid #7b3fbf;box-shadow:0 1px 3px rgba(0,0,0,0.35)"></span></div>',
    className: "nb-overview-icon",
    iconSize: [w, h],
    iconAnchor: [w / 2, h / 2],
  });
}

// ---------------------------------------------------------------------------
// Label placement
// ---------------------------------------------------------------------------
// Every label used to hang off the left of its dot at a fixed offset, so any two
// beaches within a label's width of each other stacked on top of one another —
// on the Boston board, Winthrop/Short/Constitution and the three Dorchester
// beaches were mutually unreadable. These beaches genuinely sit that close
// together, so the fix is to place the labels rather than to nudge the offset.
//
// Labels carry the full roster name, town and all ("Carson Beach — South
// Boston"). Shortening them would make placement easier, but the town is part
// of how a beach is identified everywhere else on the board, and a map label
// that disagrees with the tab above it is its own small confusion. Placement
// absorbs the extra width instead.

// Label size follows the zoom. Zoomed out, the names exist to say "a beach is
// here" and which one, so they are kept small enough to sit against their dot
// without swamping the coastline. Zooming in spreads the dots apart and buys
// back the room, so the text grows into it and becomes something you read
// rather than glance at.
//
// Clamped at both ends: below MIN the text stops being legible at all, and
// above MAX the labels start competing with the map underneath them.
const LABEL_MIN_FONT = 9;
const LABEL_MAX_FONT = 15;
// The zoom the overview opens on (see MapContainer). At or below it, labels sit
// at MIN.
const LABEL_BASE_ZOOM = 13;
const LABEL_FONT_PER_ZOOM = 1.2;
// The 1px border on each side of .nb-map-label. Small, but it is the difference
// between a label placed flush against the map edge fitting and overflowing it.
const LABEL_BORDER = 2;

interface LabelMetrics {
  fontSize: number;
  padX: number;
  padY: number;
  lineHeight: number;
  /** Full box height, matching what the DOM will actually render. */
  h: number;
  /** Canvas shorthand, so measurement uses the size we are about to draw at. */
  font: string;
}

// Padding and line height are derived from the font rather than fixed, so a
// label keeps its proportions at every size instead of getting airier as the
// text shrinks.
// The site's body face (Inter, from next/font). The canvas that measures
// labels can't read a CSS variable, so resolve it to the real family list once.
let bodyFontCache: string | null = null;
function bodyFont(): string {
  if (bodyFontCache) return bodyFontCache;
  const inter = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue("--font-inter").trim();
  bodyFontCache = inter ? `${inter}, system-ui, sans-serif` : "ui-sans-serif, system-ui, -apple-system, sans-serif";
  return bodyFontCache;
}

function labelMetrics(zoom: number): LabelMetrics {
  const raw = LABEL_MIN_FONT + (zoom - LABEL_BASE_ZOOM) * LABEL_FONT_PER_ZOOM;
  const fontSize = Math.round(
    Math.min(LABEL_MAX_FONT, Math.max(LABEL_MIN_FONT, raw))
  );
  const padX = Math.round(fontSize * 0.55);
  const padY = Math.round(fontSize * 0.28);
  const lineHeight = Math.round(fontSize * 1.15);
  return {
    fontSize,
    padX,
    padY,
    lineHeight,
    h: lineHeight + padY * 2 + LABEL_BORDER,
    font: `600 ${fontSize}px ${bodyFont()}`,
  };
}
// Keep labels this far off the map edge. Flush against it is technically inside
// and still reads as clipped.
const EDGE_MARGIN = 2;
// Keep placed labels this far apart, so near-misses still read as separate.
const LABEL_GAP = 2;

// Measure once per string with a canvas rather than estimating from character
// count: "M Street Beach" and "Malibu Beach" are the same length and noticeably
// different widths, and guessing wrong here means either overlap or wasted space.
let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, m: LabelMetrics): number {
  const estimate = text.length * m.fontSize * 0.56;
  if (typeof document === "undefined") return estimate;
  if (!measureCtx) {
    measureCtx = document.createElement("canvas").getContext("2d");
  }
  if (!measureCtx) return estimate;
  // Reassigned every call: the font size moves with the zoom, and measuring at
  // the previous size would size every box for the wrong text.
  measureCtx.font = m.font;
  return measureCtx.measureText(text).width;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w + LABEL_GAP &&
    a.x + a.w + LABEL_GAP > b.x &&
    a.y < b.y + b.h + LABEL_GAP &&
    a.y + a.h + LABEL_GAP > b.y
  );
}

// Where a label may sit relative to its dot, in preference order: beside first
// (easiest to associate with the dot), then above/below, then the diagonals.
// [dx, dy] is the offset of the label's CENTRE from the dot centre, scaled by
// the ring radius.
const CANDIDATE_DIRECTIONS: Array<[number, number]> = [
  [-1, 0], [1, 0],
  [0, -1], [0, 1],
  [-1, -1], [1, -1], [-1, 1], [1, 1],
];

// How far past the dot a crowded label may be pushed, as a multiple of the gap
// beside the dot. Deliberately shallow: a label that travels far enough to be
// unambiguous has usually travelled far enough to stop looking like it belongs
// to that dot at all. When nothing fits, overlapping slightly beats drifting —
// zooming in is what actually resolves a crowded stretch of coast.
const CANDIDATE_RINGS = [1, 1.6, 2.2, 3];

/**
 * Anything that can carry a name label: a forecast beach, or an outlook pin.
 * Outlook labels are `optional`: placed after every forecast label, and left
 * off where they would only fit by overlapping something.
 */
export type LabelPoint = { code: string; name: string; latitude: number; longitude: number; optional?: boolean };

export interface LabelPlacement {
  code: string;
  text: string;
  /** Offset of the label's top-left from the dot, in container pixels. */
  dx: number;
  dy: number;
  w: number;
  /** True when the label sits far enough out to need a connector line. */
  tethered: boolean;
  /** The metrics this placement was measured at, so the DOM matches the box. */
  m: LabelMetrics;
  /** Which candidate produced this, so the next pass can prefer it again. */
  dir: number;
  ring: number;
}

/**
 * Greedy label placement in screen space.
 *
 * Beaches are placed most-crowded-first: a beach with neighbours close by has
 * the fewest workable positions, so letting a beach with open space around it
 * claim a spot first is how you end up with no room for the one that needed it.
 * Each label takes the first candidate that clears every label already placed
 * and every dot on the map. If nothing clears — which needs a genuinely dense
 * cluster — it takes the outermost ring anyway: an overlapping label is still
 * better than a missing one.
 */
function placeLabels(
  map: L.Map,
  beaches: LabelPoint[],
  // Half the marker's width and height. A scalar radius until the pins started
  // carrying words: a band pill is three times as wide as it is tall, and
  // treating it as a circle of one or the other either let labels sit on top of
  // it or pushed them a pill's width away vertically for no reason.
  dotHalf: { x: number; y: number },
  previous: Map<string, { dir: number; ring: number }>
): LabelPlacement[] {
  const m = labelMetrics(map.getZoom());
  const points = beaches.map((b) => ({
    beach: b,
    pt: map.latLngToContainerPoint([b.latitude, b.longitude]),
  }));

  // The map's own box. A label that clears every neighbour but hangs off the
  // edge of the map is still unreadable, and on a narrow viewport that is the
  // common case rather than the rare one — the labels are a fixed width while
  // the map shrinks around them.
  const size = map.getSize();

  // Beaches whose dot is off-screen (or nearly) take no part in placement. They
  // matter because zooming in pushes most dots outside the viewport, and the
  // in-bounds rule below would otherwise drag every one of their labels back
  // into the visible box, where they pile up on each other — the labels for
  // beaches you cannot even see crowding out the ones you can. Off-screen labels
  // keep a default offset beside their dot and are simply not visible.
  // Deliberately small. A generous margin lets dots that are just outside the
  // viewport still claim in-bounds label positions, which crowds the edges with
  // labels for beaches the reader cannot see.
  const MARGIN = 8;
  const onScreen = (pt: L.Point) =>
    pt.x > -MARGIN && pt.y > -MARGIN && pt.x < size.x + MARGIN && pt.y < size.y + MARGIN;

  // Crowding = how many other dots sit within a label's reach.
  const visible = points.map(({ pt }) => onScreen(pt));

  const crowding = points.map(({ pt }) =>
    points.reduce((n, other) => {
      const d = Math.hypot(other.pt.x - pt.x, other.pt.y - pt.y);
      return d > 0 && d < 90 ? n + 1 : n;
    }, 0)
  );
  // Forecast labels claim their spots first; outlook labels fill what is left.
  const order = points
    .map((_, i) => i)
    .sort((a, b) => Number(!!points[a].beach.optional) - Number(!!points[b].beach.optional) || crowding[b] - crowding[a]);

  // Dots are obstacles too — a label across another beach's marker hides it.
  const dotRects: Rect[] = points
    .filter((_, i) => visible[i])
    .map(({ pt }) => ({
      x: pt.x - dotHalf.x,
      y: pt.y - dotHalf.y,
      w: dotHalf.x * 2,
      h: dotHalf.y * 2,
    }));

  const placed: Rect[] = [];
  const out: LabelPlacement[] = [];
  const fits = (rect: Rect) =>
    rect.x >= EDGE_MARGIN &&
    rect.y >= EDGE_MARGIN &&
    rect.x + rect.w <= size.x - EDGE_MARGIN &&
    rect.y + rect.h <= size.y - EDGE_MARGIN &&
    !placed.some((q) => overlaps(rect, q)) &&
    !dotRects.some((q) => overlaps(rect, q));

  for (const i of order) {
    const { beach, pt } = points[i];
    const text = beach.name;

    if (!visible[i]) {
      if (beach.optional) continue;
      // Off-screen: park it beside the dot and move on. No collision
      // bookkeeping, so it cannot displace anything that is actually in view.
      const w = textWidth(text, m) + m.padX * 2 + LABEL_BORDER;
      out.push({
        code: beach.code,
        text,
        dx: -(dotHalf.x + 6 + w),
        dy: -m.h / 2,
        w,
        tethered: false,
        m,
        dir: 0,
        ring: 0,
      });
      continue;
    }

    const w = textWidth(text, m) + m.padX * 2 + LABEL_BORDER;
    const h = m.h;

    // Candidates in preference order, with one exception: whatever this label
    // used last time is tried FIRST. Zoom changes the pixel distances between
    // beaches so the layout genuinely has to be redone, but most labels can
    // usually keep the spot they already had, and a set that mostly stays put
    // reads as a stable map rather than one that reshuffles on every zoom.
    //
    // This only reorders the search. The greedy pass is otherwise unchanged, so
    // packing cannot come out worse than it would have — unlike reserving old
    // positions up front, which starves later labels and forces overlaps.
    const prev = previous.get(beach.code);
    const candidates: Array<[number, number]> = [];
    if (prev) candidates.push([prev.ring, prev.dir]);
    for (let r = 0; r < CANDIDATE_RINGS.length; r++) {
      for (let d = 0; d < CANDIDATE_DIRECTIONS.length; d++) {
        if (prev && prev.ring === r && prev.dir === d) continue;
        candidates.push([r, d]);
      }
    }

    let best: { dx: number; dy: number; ring: number; dir: number } | null = null;
    // Per-axis, so a wide pill pushes labels sideways without also pushing
    // them down.
    const reachX = dotHalf.x + 6;
    const reachY = dotHalf.y + 6;
    for (const [r, d] of candidates) {
      const [ux, uy] = CANDIDATE_DIRECTIONS[d];
      // Only the gap scales with the ring. Clearing the dot costs half the
      // label's own box and that cost is fixed, so multiplying it too made wide
      // labels fly off: at ring 3.8 a 200px name sat ~490px from its dot,
      // stranded against the far edge of the map while its dot stayed put.
      // Scaling the gap alone keeps a pushed label beside the dot it names.
      const cx = pt.x + ux * (reachX * CANDIDATE_RINGS[r] + (w / 2) * Math.abs(ux));
      const cy = pt.y + uy * (reachY * CANDIDATE_RINGS[r] + (h / 2) * Math.abs(uy));
      const rect: Rect = { x: cx - w / 2, y: cy - h / 2, w, h };
      if (fits(rect)) {
        best = { dx: rect.x - pt.x, dy: rect.y - pt.y, ring: r, dir: d };
        placed.push(rect);
        break;
      }
    }

    if (!best && beach.optional) continue;
    if (!best) {
      // Nothing cleared. Fall back to the first ring beside the dot and accept
      // the overlap — a label you can half-read beats one that isn't there —
      // but still clamp it inside the map, since a label pushed off the edge is
      // not readable at all.
      const cx = pt.x - (dotHalf.x + 6 + w / 2);
      const clamp = (v: number, span: number, box: number) =>
        Math.min(Math.max(v, EDGE_MARGIN), Math.max(box - span - EDGE_MARGIN, EDGE_MARGIN));
      const x = clamp(cx - w / 2, w, size.x);
      const y = clamp(pt.y - h / 2, h, size.y);
      const rect: Rect = { x, y, w, h };
      best = { dx: rect.x - pt.x, dy: rect.y - pt.y, ring: 1, dir: 0 };
      placed.push(rect);
    }

    out.push({
      code: beach.code,
      text,
      dx: best.dx,
      dy: best.dy,
      w,
      tethered: best.ring > 0,
      m,
      dir: best.dir,
      ring: best.ring,
    });
  }
  return out;
}

// The labels themselves, as their own markers so their pixel offset is ours to
// set — a Leaflet tooltip only exposes a fixed direction + offset, which is what
// made them collide in the first place.
function BeachLabels({
  beaches,
  dotHalf,
  labelMinZoom,
  onSelect,
}: {
  beaches: LabelPoint[];
  dotHalf: { x: number; y: number };
  labelMinZoom: number;
  onSelect: (code: string) => void;
}) {
  const map = useMap();
  const [placements, setPlacements] = useState<LabelPlacement[]>([]);
  // Which candidate each label used last time, fed back in so placement tries
  // that spot first and most labels keep it. A ref rather than state: reading it
  // must not make recompute a new function, or the effect below would
  // resubscribe on every pass.
  const previous = useRef(new Map<string, { dir: number; ring: number }>());

  const recompute = useCallback(() => {
    const next = map.getZoom() >= labelMinZoom
      ? placeLabels(map, beaches, dotHalf, previous.current)
      : [];
    previous.current = new Map(next.map((p) => [p.code, { dir: p.dir, ring: p.ring }]));
    setPlacements(next);
  }, [map, beaches, dotHalf, labelMinZoom]);

  useEffect(() => {
    // Deferred rather than called inline: placement reads container pixel
    // coordinates, and on the first effect tick the map has not finished
    // sizing itself, so measuring now would place every label against a
    // stale viewport. (It also avoids a synchronous setState inside the
    // effect, which would cascade a second render.) FitAll's fitBounds
    // fires moveend/zoomend right after, which recomputes again anyway.
    const frame = requestAnimationFrame(recompute);
    // Zoom and resize only — deliberately NOT pan.
    //
    // Panning translates every dot by the same vector, so the beaches' positions
    // relative to each other do not change and a layout that was collision-free
    // before the pan still is. Recomputing would do no useful work and would
    // reshuffle labels under the reader's cursor while they drag — labels
    // flipping from one side of their dot to the other mid-pan reads as the map
    // being unstable. The label markers are anchored to their beach's latlng, so
    // Leaflet translates them along with the dots for free.
    //
    // Zoom genuinely changes the problem: it changes the pixel distance between
    // beaches, so a layout that fitted at one zoom may not at another. Resize
    // changes the box the labels have to fit inside.
    map.on("zoomend", recompute);
    map.on("resize", recompute);
    return () => {
      cancelAnimationFrame(frame);
      map.off("zoomend", recompute);
      map.off("resize", recompute);
    };
  }, [map, recompute]);

  const byCode = useMemo(
    () => new Map(beaches.map((b) => [b.code, b])),
    [beaches]
  );

  return (
    <>
      {placements.map((p) => {
        const beach = byCode.get(p.code);
        if (!beach) return null;
        const h = p.m.h;
        // A connector for labels pushed past the first ring, so a reader can
        // still tell which dot a displaced label belongs to.
        const tether = p.tethered
          ? `<span class="nb-map-label-tether" style="left:${-p.dx}px;top:${-p.dy}px"></span>`
          : "";
        const icon = L.divIcon({
          className: "nb-map-label-icon",
          html:
            `${tether}<span class="nb-map-label" style="font-size:${p.m.fontSize}px;` +
            (beach.optional ? "color:#5b2f99;" : "") +
            `padding:${p.m.padY}px ${p.m.padX}px;line-height:${p.m.lineHeight}px">` +
            `${escapeHtml(p.text)}</span>`,
          iconSize: [p.w, h],
          // iconAnchor is the icon point that sits on the marker's location, so
          // negating the offset puts the label's top-left at (dot + offset).
          iconAnchor: [-p.dx, -p.dy],
        });
        return (
          <Marker
            key={`label-${p.code}`}
            position={[beach.latitude, beach.longitude]}
            icon={icon}
            eventHandlers={{ click: () => onSelect(p.code) }}
            keyboard={false}
          />
        );
      })}
    </>
  );
}

// Beach names come from a backend roster, so they are escaped rather than
// interpolated raw into the divIcon's HTML.
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Frame all beaches with a little breathing room so every spot is visible at once.
type MapPoint = { latitude: number; longitude: number };

function FitAll({ beaches }: { beaches: MapPoint[] }) {
  const map = useMap();
  useEffect(() => {
    if (beaches.length === 0) return;
    const bounds = L.latLngBounds(
      beaches.map((b) => [b.latitude, b.longitude] as [number, number])
    );
    map.fitBounds(bounds, { padding: [56, 56], maxZoom: 14 });
  }, [beaches, map]);
  return null;
}

function MapInteractionAnalytics() {
  const map = useMap();
  useEffect(() => trackMapInteractions(map, (interaction) => {
    posthog.capture("map_interacted", { interaction_type: interaction });
  }), [map]);
  return null;
}

// ---------------------------------------------------------------------------
// One-time tap hint
// ---------------------------------------------------------------------------

const TAP_HINT_KEY = "neptune.mapTapHintSeen";
const TAP_HINT_TEXT = "Tap a beach to see today’s forecast and what’s driving it.";

function readHintSeen(): boolean {
  try {
    return window.localStorage.getItem(TAP_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function writeHintSeen() {
  try {
    window.localStorage.setItem(TAP_HINT_KEY, "1");
  } catch {
    // Storage blocked: the hint still goes away for this page load.
  }
}

const HINT_ICON = L.divIcon({
  // A 1px anchor box sitting just above the dot; the bubble hangs off its
  // bottom edge so its arrow points at the dot below.
  html:
    `<div class="${styles.hint}" role="note">` +
    `<span>${TAP_HINT_TEXT}</span>` +
    `<button type="button" class="${styles.hintClose}" data-hint-close aria-label="Dismiss tip">×</button>` +
    `</div>`,
  className: styles.hintIcon,
  iconSize: [1, 1],
  iconAnchor: [0, 20],
});

/**
 * Points at the forecast dot nearest the middle of the current view, and moves
 * with the map until the reader taps a beach or closes it.
 */
function TapHint({ beaches, onDismiss }: { beaches: BeachData[]; onDismiss: () => void }) {
  const map = useMap();
  const [target, setTarget] = useState<BeachData | null>(null);
  useEffect(() => {
    const place = () => {
      const bounds = map.getBounds();
      const center = map.getCenter();
      let best: BeachData | null = null;
      let bestDistance = Infinity;
      for (const b of beaches) {
        if (!Number.isFinite(b.latitude) || !Number.isFinite(b.longitude)) continue;
        if (!bounds.contains([b.latitude, b.longitude])) continue;
        const d = map.distance(center, [b.latitude, b.longitude]);
        if (d < bestDistance) { best = b; bestDistance = d; }
      }
      setTarget(best);
    };
    place();
    map.on("moveend", place);
    return () => { map.off("moveend", place); };
  }, [map, beaches]);
  if (!target) return null;
  return (
    <Marker
      position={[target.latitude, target.longitude]}
      icon={HINT_ICON}
      zIndexOffset={2000}
      keyboard={false}
      eventHandlers={{ click: onDismiss }}
    />
  );
}

function NearbyLocation({ beaches, extras = NO_POINTS, onLocated, autoLocate = true }: { beaches: MapPoint[]; extras?: MapPoint[]; onLocated?: (latitude: number, longitude: number) => void; autoLocate?: boolean }) {
  const map = useMap();
  const interacted = useRef(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // includeSelf: also keep the reader's own position in view (the Center on
  // me button). Not for the approximate IP location, which can be miles off.
  const focus = useCallback((latitude: number, longitude: number, includeSelf = false) => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
    const closest = (list: MapPoint[], n: number) => list.filter(b => Number.isFinite(b.latitude) && Number.isFinite(b.longitude))
      .map(b => ({ beach: b, distance: map.distance([latitude, longitude], [b.latitude, b.longitude]) }))
      .sort((a, b) => a.distance - b.distance).slice(0, n);
    // The nearest three beaches, plus the nearest two outlook beaches when
    // outlooks are shown, so the local view never hides one kind entirely.
    const nearest = [...closest(beaches, 3), ...closest(extras, 2).filter(x => x.distance <= 300000)]
      .sort((a, b) => a.distance - b.distance);
    if (!nearest.length || nearest[0].distance > 300000) return false;
    const points = nearest.map(({ beach }) => [beach.latitude, beach.longitude] as [number, number]);
    if (includeSelf) points.push([latitude, longitude]);
    map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 14 });
    return true;
  }, [beaches, extras, map]);
  useEffect(() => {
    // A map opened on a searched place stays there; the IP guess would move it.
    if (!autoLocate) return;
    const controller = new AbortController();
    const container = map.getContainer();
    const mark = () => { interacted.current = true; };
    container.addEventListener("pointerdown", mark);
    container.addEventListener("wheel", mark);
    container.addEventListener("keydown", mark);
    fetch("/api/map-location", { cache: "no-store", signal: controller.signal })
      .then(r => r.ok ? r.json() : null)
      .then(location => {
        if (!controller.signal.aborted && !interacted.current && location && focus(location.latitude, location.longitude)) setMessage("Showing beaches near your approximate location.");
      }).catch(() => {});
    return () => {
      controller.abort();
      container.removeEventListener("pointerdown", mark);
      container.removeEventListener("wheel", mark);
      container.removeEventListener("keydown", mark);
    };
  }, [map, focus, autoLocate]);
  const locate = () => {
    interacted.current = true;
    posthog.capture("map_interacted", { interaction_type: "locate" });
    if (!navigator.geolocation) { setMessage("Location is unavailable. You can browse the map manually."); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(position => {
      setBusy(false);
      onLocated?.(position.coords.latitude, position.coords.longitude);
      setMessage(focus(position.coords.latitude, position.coords.longitude, true) ? "Showing your closest monitored beaches." : "No monitored beaches nearby. Browse the California map.");
    }, () => { setBusy(false); setMessage("Couldn’t access your location. You can browse the map manually."); }, { timeout: 10000, maximumAge: 300000 });
  };
  return <div className="absolute right-3 top-3 z-[1000]" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
    <button type="button" disabled={busy} onClick={locate} aria-label={busy ? "Finding your location" : "Center on me"} title="Center on me" aria-busy={busy} className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 shadow hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60">{busy ? <LoaderCircle size={22} className="animate-spin" aria-hidden="true" /> : <LocateFixed size={22} aria-hidden="true" />}</button>
    {message && <p role="status" className="sr-only">{message}</p>}
  </div>;
}

/**
 * Two-finger map, one-finger page. On a touch screen a map that fills the
 * screen otherwise swallows every swipe, and the reader cannot scroll past it.
 * With dragging off, Leaflet drops its .leaflet-touch-drag class, so the
 * container's touch-action becomes "pan-x pan-y": one finger scrolls the
 * page, while a two-finger gesture still reaches Leaflet's pinch handler,
 * which pans and zooms together. A one-finger swipe over the map shows a hint
 * instead. Taps still reach the markers; a tap is not a drag. Touch screens
 * only: a mouse keeps normal dragging.
 */
function CooperativeGestures() {
  const map = useMap();
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia("(pointer: coarse)").matches) return;
    map.dragging.disable();
    const container = map.getContainer();
    let start: { x: number; y: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onStart = (event: TouchEvent) => {
      start = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
      if (event.touches.length > 1) setHint(false);
    };
    const onMove = (event: TouchEvent) => {
      if (!start || event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (dx * dx + dy * dy < 100) return;
      start = null;
      setHint(true);
      clearTimeout(timer);
      timer = setTimeout(() => setHint(false), 1400);
    };
    container.addEventListener("touchstart", onStart, { passive: true });
    container.addEventListener("touchmove", onMove, { passive: true });
    return () => {
      clearTimeout(timer);
      container.removeEventListener("touchstart", onStart);
      container.removeEventListener("touchmove", onMove);
      map.dragging.enable();
    };
  }, [map]);
  return (
    <div className={`${styles.gestureHint} ${hint ? styles.gestureHintShown : ""}`} aria-hidden="true">
      <span>Use two fingers to move the map</span>
    </div>
  );
}

/**
 * Trackpad pinch zooms the map on desktop. Browsers report a pinch as a wheel
 * event with ctrlKey set (Ctrl + mouse wheel looks the same), so only those
 * are taken, and their default (zooming the whole page) is stopped. A plain
 * two-finger scroll is left alone and still scrolls the page, which is why
 * Leaflet's own scrollWheelZoom stays off. A pinch fires many small events;
 * they are summed and applied one zoom level at a time around the pointer.
 */
function TrackpadPinchZoom() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    let pending = 0;
    let last = 0;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      pending += event.deltaY;
      const now = performance.now();
      if (Math.abs(pending) < 24 || now - last < 140) return;
      const step = pending > 0 ? -1 : 1;
      pending = 0;
      last = now;
      map.setZoomAround(map.mouseEventToContainerPoint(event as unknown as MouseEvent), map.getZoom() + step);
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => container.removeEventListener("wheel", onWheel);
  }, [map]);
  return null;
}

// The reader's own position: a blue dot with a soft halo, the convention
// every maps app uses. Not interactive, so it never steals a tap on a beach.
const USER_LOCATION_ICON = L.divIcon({
  html:
    '<div style="position:relative;width:22px;height:22px">' +
    '<span style="position:absolute;inset:0;border-radius:9999px;background:rgba(37,99,235,0.18)"></span>' +
    '<span style="position:absolute;left:5px;top:5px;width:12px;height:12px;border-radius:9999px;' +
    'background:#2563eb;border:2px solid #ffffff;box-sizing:border-box;box-shadow:0 1px 3px rgba(0,0,0,0.35)"></span>' +
    "</div>",
  className: "nb-user-location",
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

/**
 * The blue dot, drawn above the beach markers so it is never buried in a
 * cluster (it is not interactive, so taps pass through to the beach beneath).
 * When the position first arrives or changes, the map frames the reader and
 * their three nearest beaches, the same view the locate button gives.
 */
function UserLocation({ position, beaches, frame = true }: { position: [number, number]; beaches: MapPoint[]; frame?: boolean }) {
  const map = useMap();
  const [latitude, longitude] = position;
  useEffect(() => {
    if (!frame) return;
    const nearest = beaches
      .filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude))
      .map((b) => ({ b, d: map.distance([latitude, longitude], [b.latitude, b.longitude]) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .filter((x) => x.d <= 300000);
    const points: [number, number][] = [[latitude, longitude], ...nearest.map(({ b }) => [b.latitude, b.longitude] as [number, number])];
    map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 14 });
    // Re-frame only when the position itself changes, not when the beach
    // list re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, latitude, longitude]);
  return <Marker position={position} icon={USER_LOCATION_ICON} interactive={false} keyboard={false} zIndexOffset={1000} />;
}

export type MapFocus = { latitude: number; longitude: number; zoom: number };

/**
 * Opens the map on a searched place, and moves it when the reader searches
 * another one while the map is already open.
 */
function FocusView({ focus }: { focus: MapFocus }) {
  const map = useMap();
  useEffect(() => {
    map.setView([focus.latitude, focus.longitude], focus.zoom);
  }, [map, focus]);
  return null;
}

/**
 * Where each remembered map was last left, by viewKey, for this page load.
 * Opening a beach unmounts the map; coming back (the Map tab or the browser's
 * back button) remounts it, and without this it re-framed the whole state, so
 * a reader who had panned to Ventura landed back near Seal Beach.
 * focusKey is the focus (a searched city, a beach) the map had at the time.
 */
const savedViews = new Map<string, { focusKey: string; view: MapFocus }>();

/** Keeps savedViews up to date as the reader pans and zooms. */
function RememberView({ viewKey, focusKey }: { viewKey: string; focusKey: string }) {
  const map = useMap();
  useEffect(() => {
    const save = () => {
      const c = map.getCenter();
      savedViews.set(viewKey, { focusKey, view: { latitude: c.lat, longitude: c.lng, zoom: map.getZoom() } });
    };
    map.on("moveend", save);
    return () => { map.off("moveend", save); };
  }, [map, viewKey, focusKey]);
  return null;
}

/**
 * Leaflet only re-measures on window resize. When the container changes size
 * on its own (the homepage's Expand map), tell it, or the tiles stop short.
 */
function TrackContainerSize() {
  const map = useMap();
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export default function OverviewMap({
  beaches,
  fallbackCenter,
  binaryVerdict,
  labelMinZoom = 0,
  locateNearby = false,
  onSelect,
  outlookPins = NO_OUTLOOKS,
  onSelectOutlook,
  markerStyle = "band",
  tapHint = false,
  onLocated,
  cooperativeGestures = false,
  trackpadPinchZoom = false,
  userLocation = null,
  focus = null,
  viewKey,
}: {
  beaches: BeachData[];
  fallbackCenter: [number, number];
  binaryVerdict: boolean;
  labelMinZoom?: number;
  locateNearby?: boolean;
  onSelect: (code: string) => void;
  /** "band" (default): pill with the risk word. "ring": small coloured ring, no word. */
  markerStyle?: MarkerStyle;
  /** Show the one-time "tap a beach" tip until the reader taps or closes it. */
  tapHint?: boolean;
  /** Called with the reader's precise location after they press the locate button. */
  onLocated?: (latitude: number, longitude: number) => void;
  /** Touch screens: one finger scrolls the page, two fingers move the map. */
  cooperativeGestures?: boolean;
  /** Desktop: a trackpad pinch zooms the map; a plain two-finger scroll still scrolls the page. */
  trackpadPinchZoom?: boolean;
  /** The reader's precise position, shown as a blue dot. null hides it. */
  userLocation?: [number, number] | null;
  /** A searched place to open on, instead of framing every beach. */
  focus?: MapFocus | null;
  /**
   * Remember where the reader left this map and reopen it there, unless it is
   * opened on a new focus (a different searched city or beach).
   */
  viewKey?: string;
  /** Water Quality Outlook beaches. Empty unless the outlooks flag is on. */
  outlookPins?: OutlookPin[];
  onSelectOutlook?: (siteId: string, code: string) => void;
}) {
  const points = useMemo<MapPoint[]>(() => [...beaches, ...outlookPins], [beaches, outlookPins]);
  const center = useMemo<[number, number]>(() => {
    if (points.length === 0) return fallbackCenter;
    const avgLat = points.reduce((s, b) => s + b.latitude, 0) / points.length;
    const avgLon = points.reduce((s, b) => s + b.longitude, 0) / points.length;
    return [avgLat, avgLon];
  }, [points, fallbackCenter]);
  const outlookDot = useMemo(() => outlookIcon(), []);
  // Read once, when the map mounts: the view to reopen on, if any. A map with
  // no focus, or with the same focus it had when it was left, goes back to
  // where the reader left it; a new focus wins.
  const focusKey = focus ? `${focus.latitude},${focus.longitude},${focus.zoom}` : "";
  const [restore] = useState(() => {
    const saved = viewKey ? savedViews.get(viewKey) : undefined;
    return saved && (!focus || saved.focusKey === focusKey) ? { view: saved.view, focusKey } : null;
  });
  // Until the focus changes (a new search while the map is open).
  const restoring = restore !== null && restore.focusKey === focusKey;
  // Outlook pins get name labels too, one per beach (a site's first station),
  // placed after the forecast labels so they never push one aside.
  const labelPoints = useMemo<LabelPoint[]>(() => {
    // One label per beach, hung off its middle station: Long Beach's dozen
    // stations stretch for miles, and a label at one end reads as naming
    // that end only.
    const bySite = new Map<string, OutlookPin[]>();
    for (const p of outlookPins) bySite.set(p.siteId, [...(bySite.get(p.siteId) ?? []), p]);
    const outlookLabels: LabelPoint[] = [...bySite.values()].map((pins) => {
      const sorted = [...pins].sort((a, b) => a.longitude - b.longitude);
      const p = sorted[Math.floor((sorted.length - 1) / 2)];
      return { code: `o:${p.id}`, name: p.siteName ?? p.name, latitude: p.latitude, longitude: p.longitude, optional: true };
    });
    return [...beaches, ...outlookLabels];
  }, [beaches, outlookPins]);
  const outlookById = useMemo(() => new Map(outlookPins.map((p) => [p.id, p])), [outlookPins]);
  const selectLabel = useCallback((code: string) => {
    if (!code.startsWith("o:")) return onSelect(code);
    const pin = outlookById.get(code.slice(2));
    if (pin) onSelectOutlook?.(pin.siteId, pin.id);
  }, [onSelect, onSelectOutlook, outlookById]);
  // The map is client-only (ssr: false), so storage can be read up front.
  const [hintOpen, setHintOpen] = useState(() => tapHint && !readHintSeen());
  const dismissHint = (method: "close" | "beach_tap") => {
    if (!hintOpen) return;
    setHintOpen(false);
    writeHintSeen();
    posthog.capture("map_tap_hint_dismissed", { method });
  };

  return (
    <MapContainer
      center={restore ? [restore.view.latitude, restore.view.longitude] : focus ? [focus.latitude, focus.longitude] : center}
      zoom={restore?.view.zoom ?? focus?.zoom ?? 13}
      scrollWheelZoom={false}
      style={{ height: "100%", width: "100%" }}
    >
      <TileLayer
        url={BASEMAP_URL}
        attribution={BASEMAP_ATTRIBUTION}
        subdomains={BASEMAP_SUBDOMAINS}
        maxZoom={BASEMAP_MAX_ZOOM}
      />
      {restoring ? null : focus ? <FocusView focus={focus} /> : <FitAll beaches={points} />}
      {viewKey && <RememberView viewKey={viewKey} focusKey={focusKey} />}
      <MapInteractionAnalytics />
      {hintOpen && beaches.length > 0 && <TapHint beaches={beaches} onDismiss={() => dismissHint("close")} />}
      {locateNearby && <NearbyLocation beaches={beaches} extras={outlookPins} onLocated={onLocated} autoLocate={!focus && !restoring} />}
      {cooperativeGestures && <CooperativeGestures />}
      <TrackContainerSize />
      {trackpadPinchZoom && <TrackpadPinchZoom />}
      {userLocation && <UserLocation position={userLocation} beaches={beaches} frame={!focus && !restoring} />}
      {/* Outlooks first and pushed down the stack: forecasts stay on top. */}
      {outlookPins.map((p) => (
        <Marker
          key={`outlook-${p.id}`}
          position={[p.latitude, p.longitude]}
          icon={outlookDot}
          zIndexOffset={-1000}
          eventHandlers={{ click: () => { dismissHint("beach_tap"); onSelectOutlook?.(p.siteId, p.id); } }}
          keyboard
          title={`${p.name} (station ${p.id}): Water Quality Outlook`}
        />
      ))}
      {beaches.map((b) => (
        <Marker
          key={b.code}
          position={[b.latitude, b.longitude]}
          icon={dotIcon(b, binaryVerdict, markerStyle)}
          eventHandlers={{ click: () => { dismissHint("beach_tap"); onSelect(b.code); } }}
          keyboard
          // The ring carries only the number, so the risk band goes in the
          // title for hover and screen readers.
          title={markerStyle === "ring" && !binaryVerdict ? `${b.name}: Neptune Index ${neptuneIndex(b.probability)}, ${STATUS_BAND[b.status].short}` : b.name}
        />
      ))}
      {/* Labels are a separate layer so they can be positioned around the dots
          rather than all hanging off the same side. Rendered after the dots so
          they stack above them. */}
      <BeachLabels
        labelMinZoom={labelMinZoom}
        beaches={labelPoints}
        dotHalf={
          binaryVerdict
            ? { x: PLAIN_DOT[0] / 2, y: PLAIN_DOT[1] / 2 }
            : markerStyle === "ring"
            ? { x: RING_DOT[0] / 2, y: RING_DOT[1] / 2 }
            : { x: BAND_DOT[0] / 2, y: BAND_DOT[1] / 2 }
        }
        onSelect={selectLabel}
      />
    </MapContainer>
  );
}
