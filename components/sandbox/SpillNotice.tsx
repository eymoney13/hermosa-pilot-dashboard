import { ArrowUpRight } from "lucide-react";
import type { SpillImpact } from "@/lib/spills";
import s from "./SpillNotice.module.css";

function reportedOn(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
}

// A sewage spill read out of the news feed (lib/spills.ts). Closure: this beach's
// prediction has already been raised to high, and this says why. Nearby: the
// prediction is the model's own; this just says what was reported up the coast.
//
// The only link is the county health department's closure page, the official
// word on whether the water is open. The news article that triggered the notice
// is not linked: it is a secondary source and its URL is not ours to vouch for.
export default function SpillNotice({ spill, advisory }: { spill: SpillImpact; advisory: { label: string; href: string } }) {
  const closure = spill.tier === "closure";
  const date = reportedOn(spill.published);
  const where = spill.vague
    ? `in ${spill.place}`
    : closure
      ? `at ${spill.place}`
      : `${spill.miles < 1 ? "under a mile" : `${Math.round(spill.miles)} mi`} away at ${spill.place}`;
  const when = date ? ` on ${date}` : "";
  return (
    <aside className={`${s.notice} ${closure ? s.closure : s.nearby}`} role={closure ? "alert" : "status"} aria-label="Sewage spill notice">
      <strong>{closure ? "Sewage spill closure" : "Sewage spill reported nearby"}</strong>
      <p>
        {closure
          ? `A sewage spill was reported ${where}${when}. Avoid contact with the ocean water and wet sand until health officials reopen the beach.`
          : `A sewage spill was reported ${where}${when}. Water quality here may also be affected; check before you go in.`}
      </p>
      <p className={s.links}>
        <a href={advisory.href} target="_blank" rel="noopener noreferrer">
          {advisory.label} beach closures <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </p>
    </aside>
  );
}
