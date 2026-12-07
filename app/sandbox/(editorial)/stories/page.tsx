import LocalPageEditor from "@/components/local-editor/LocalPageEditor";
import { readPageDraft } from "@/lib/local-editor/howItWorksDraft";
import type { Metadata } from "next";
import Link from "next/link";
import { Montserrat } from "next/font/google";
import { RISK_TIERS } from "@/components/california-sandbox/lib/data";
import base from "../how-it-works/HowItWorks.module.css";
import s from "./Stories.module.css";

export const metadata: Metadata = { title: "Why It Matters · Neptune" };

// Why It Matters, in the same bold block style as How Neptune Works (the Dec
// 2026 redesign): orange, turquoise and white bands joined by wave edges.
//
// NOTHING HERE IS INVENTED. There are no quotes, no testimonials, no partners
// and no photographs, because the repository contains none that are verified
// (see docs/SANDBOX_UI_HANDOFF.md). The figures shown large (7M+, 8 days, 2
// weeks) are the ones the copy already states.
//
// Max's illness is told as HIS EXPERIENCE and as the reason the company exists.
// It does not claim a water test established a cause, because no such test is
// in evidence. Keep it that way.

const montserrat = Montserrat({ subsets: ["latin"], weight: ["500", "600", "700", "800", "900"] });

// The mailbox a person actually reads. Mirrors lib/alertSend.ts's REPLY_TO
// rather than importing it, which would pull the server-only mail stack into a
// page; the fallback is deliberately the same string so the two cannot drift
// apart silently.
const CONTACT = process.env.GMAIL_REPLY_TO ?? "ethan@projectneptune.co";
const SHARE_SUBJECT = encodeURIComponent("My Neptune story");
const SHARE_BODY = encodeURIComponent(
  "Which beach do you use, and what would you want Neptune to tell you before you get in?\n\n"
);
const SHARE_HREF = `mailto:${CONTACT}?subject=${SHARE_SUBJECT}&body=${SHARE_BODY}`;

// The same band colours as the Neptune Index on How Neptune Works.
const BAND_FILL = ["#2E8B4E", "#D4C62E", "#D03434", "#8E1B1B"];

// A wave edge from one band's colour into the next. Two shapes, alternated.
const WAVES = [
  "M0 48 C 160 8, 320 8, 480 40 S 800 80, 960 44 S 1280 0, 1440 36 V80 H0 Z",
  "M0 30 C 200 70, 400 70, 600 36 S 1000 0, 1200 34 S 1380 64, 1440 50 V80 H0 Z",
  "M0 56 C 240 16, 480 16, 720 48 S 1200 72, 1440 28 V80 H0 Z",
];
function Wave({ from, to, shape }: { from: string; to: string; shape: number }) {
  return (
    <div className={s.wave} style={{ background: from }} aria-hidden="true">
      <svg viewBox="0 0 1440 80" preserveAspectRatio="none"><path d={WAVES[shape]} fill={to} /></svg>
    </div>
  );
}
const ORANGE = "#F28232", TEAL = "#38B0C9", WHITE = "#FFFFFF";

export default async function StoriesPage() {
  const page = (
    <div className={`${base.page} ${montserrat.className}`}>
      <section className={`${base.band} ${base.orange} ${s.flushBottom}`}>
        <div className={base.inner}>
          <h1 className={s.heroTitle}>The ocean is mostly a mystery. But answering &ldquo;will it get me sick?&rdquo; shouldn&rsquo;t be.</h1>
          <div className={s.heroRow}>
            <p className={`${base.lead} ${s.heroLead}`}>We check the weather before heading out. The air quality is shown too. But when it comes to the water itself, the information we need can be hard to find or already out of date.</p>
            <div className={s.stat}>
              <strong>7M+</strong>
              <span>Americans get sick from the ocean each year.</span>
            </div>
          </div>
          <div className={s.actions}>
            <Link className={`${s.pill} ${s.pillWhite}`} href="/california"><span data-local-copy>Check your beach</span></Link>
            <Link className={s.textLink} href="/california/how-it-works"><span data-local-copy>See how the forecast is built</span></Link>
          </div>
        </div>
      </section>
      <Wave from={ORANGE} to={TEAL} shape={0} />

      {/* The origin story. Narrative about a person, not a quotation from him. */}
      <section className={`${base.band} ${base.teal} ${s.flush}`}>
        <div className={`${base.inner} ${s.splitRow}`}>
          <div className={s.splitText}>
            <h2>The surf trip that started it</h2>
            <p className={base.body}>Project Neptune began after co-founder Max became seriously ill with a staph infection following a surf trip in Mexico.</p>
            <p className={base.body}>He spent eight days in the hospital receiving IV antibiotics, followed by two more weeks of treatment at home.</p>
          </div>
          <div className={s.originSide}>
            <div className={s.figures}>
              <div><strong aria-hidden="true">8</strong><span><span className={s.srOnly}>8 </span>days in the hospital</span></div>
              <div><strong aria-hidden="true">2</strong><span><span className={s.srOnly}>2 </span>more weeks of treatment at home</span></div>
            </div>
            <p className={s.question}>The experience left us with a question. What if people could check the likely water quality before getting in, as easily as they check the weather?</p>
          </div>
        </div>
      </section>
      <Wave from={TEAL} to={WHITE} shape={1} />

      <section className={`${base.band} ${base.white} ${s.flush}`}>
        <div className={base.inner}>
          <h2>The water can change before the next test</h2>
          <p className={base.body}>Official water testing is essential, but a sample captures conditions at one place and time. Lab results can take a day or two, while rain, runoff, and ocean conditions keep changing.</p>
          <p className={base.body}>That leaves a gap between what the last test showed and what someone wants to know before going in today.</p>

          <div className={`${s.splitRow} ${s.building}`}>
            <div className={s.splitText}>
              <h2>A forecast for the water</h2>
              <p className={base.body}>Neptune uses years of official bacteria test results and current environmental conditions to estimate the chance of elevated bacteria at each beach. We turn that forecast into a simple Neptune Index so people can make a more informed choice.</p>
              <Link className={`${s.pill} ${s.pillTeal}`} href="/california/how-it-works"><span data-local-copy>See how the forecast is built</span></Link>
            </div>
            <div className={s.indexCard}>
              <h3>The Neptune Index</h3>
              <div className={s.indexBar} aria-hidden="true">
                {RISK_TIERS.map((tier, i) => <span key={tier.range} style={{ background: BAND_FILL[i] }} />)}
              </div>
              <p>It complements official advisories and closures. It does not replace them.</p>
            </div>
          </div>
        </div>
      </section>
      <Wave from={WHITE} to={ORANGE} shape={2} />

      {/* Space held for real stories, with no card pretending to be one. When
          verified stories arrive with consent, they go here. */}
      <section className={`${base.band} ${base.orange} ${s.flush}`}>
        <div className={`${base.inner} ${s.inviteRow}`}>
          <div className={s.splitText}>
            <h2>Share your story</h2>
            <p className={base.lead}>If the water has changed a plan of yours, got you sick, or cost you a day, we would like to hear about it.</p>
          </div>
          <a className={`${s.pill} ${s.pillWhite} ${s.pillLarge}`} href={SHARE_HREF}><span data-local-copy>Share your story</span></a>
        </div>
      </section>
      <Wave from={ORANGE} to={TEAL} shape={0} />

      <section className={`${base.band} ${base.teal} ${s.flushTop}`}>
        <div className={`${base.inner} ${s.closing}`}>
          <h2>Built for the people who love the water.</h2>
          <p className={`${base.lead} ${s.closingLead}`}>Swimmers, parents, surfers, and anyone who gets in the water deserve information they can understand and use. We’re starting in the Los Angeles region and building Neptune with feedback from the communities who use these beaches.</p>
          <div className={`${s.actions} ${s.actionsCenter}`}>
            <Link className={`${s.pill} ${s.pillWhite}`} href="/california"><span data-local-copy>Check your beach</span></Link>
            <a className={`${s.pill} ${s.pillOrange}`} href={SHARE_HREF}><span data-local-copy>Share your story</span></a>
          </div>
        </div>
      </section>
    </div>
  );
  if (process.env.NODE_ENV !== "development") return page;
  return <LocalPageEditor key="stories" pageId="stories" initialDraft={await readPageDraft("stories")}>{page}</LocalPageEditor>;
}
