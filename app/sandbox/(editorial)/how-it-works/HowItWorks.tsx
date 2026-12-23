import Image from "next/image";
import { montserrat } from "@/lib/fonts/montserrat";
import LocalPageEditor from "@/components/local-editor/LocalPageEditor";
import { readHowItWorksDraft } from "@/lib/local-editor/howItWorksDraft";
import { EPA_MPN_THRESHOLD } from "@/components/california-sandbox/lib/data";
import { RISK_TIERS } from "@/lib/data";
import s from "./HowItWorks.module.css";

// How Neptune Works, in the bold block style of the Dec 2026 redesign: solid
// orange and turquoise bands, heavy uppercase headlines, rounded cards. No
// numbered sections or eyebrow labels.
//
// Copy is written to be checkable: the bands and the threshold are imported
// from lib/data, and nothing claims an accuracy figure (the board reports
// accuracy per station). Nothing suggests Neptune measures water: it forecasts.


// The bands' fills here are darker than the board's swatches so white and dark
// text both read on them; the ranges come from RISK_TIERS.
const BAND_STYLE = [
  { background: "#2E8B4E", color: "#FFFFFF", name: "Good" },
  { background: "#D4C62E", color: "#2E2A08", name: "Moderate" },
  { background: "#EF9F27", color: "#3d2402", name: "Unhealthy for sensitive groups" },
  { background: "#D03434", color: "#FFFFFF", name: "Unhealthy" },
];

const WATCHES = ["Rainfall", "Tides", "Waves", "River discharge", "Sunlight", "Water temperature"];

const FAQ = [
  {
    q: "What is enterococcus?",
    a: "A group of bacteria that lives in the guts of people and animals. It is hard to test seawater for every germ that might make you ill, so agencies test for Enterococcus instead and use it as an indicator: more of it suggests a greater chance that sewage or runoff has reached the water. Finding it does not identify any particular illness or organism. It is a signal worth paying attention to, not a diagnosis.",
  },
  {
    q: "Does Neptune collect its own water samples?",
    a: "No. Neptune does not sample, test, or measure water. Every lab result it learns from was collected by an official monitoring program. What Neptune adds is a forecast between those tests, built from that record plus current conditions.",
  },
  {
    q: "Does this replace official advisories?",
    a: "No, and it is not meant to. A posted closure or advisory comes from people who sampled that water and have the authority to act on it. Neptune is an estimate. If the two ever disagree, the official notice is the one that counts. Check it before you get in.",
  },
  {
    q: "Why does the forecast change?",
    a: "Because the ocean does. A day of rain, a big swell or a spring tide can all move the estimate, and Neptune recalculates once a day with the latest conditions. A beach that read Low yesterday can read Moderate today.",
  },
];

function Arrow({ className }: { className?: string }) {
  return (
    <svg className={className ?? s.arrow} width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
      <path d="M2 10h22M16 3l8 7-8 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The How Neptune Works page body, shared by /sandbox and /california. */
export default async function HowItWorks() {
  const page = (
    <div className={`${s.page} ${montserrat.className}`}>
      <section className={`${s.band} ${s.orange}`}>
        <div className={`${s.inner} ${s.heroRow}`}>
          <div className={s.heroText}>
            <h1>How’s the water? Here’s how we know.</h1>
            <p className={s.lead}>Neptune forecasts the chance of elevated bacteria at your beach for today and the next three days, without waiting on a lab.</p>
          </div>
          {/* A real screenshot of a beach's reading card as a Pro member sees it,
              with the next three days (Hermosa Beach, Dec 6 2026;
              public/how-it-works/hermosa-card-pro.png), captured at phone width and
              3x. It shows that day's reading, not today's. */}
          <figure className={s.example}>
            <Image
              src="/how-it-works/hermosa-card-pro.png"
              width={1098}
              height={1006}
              sizes="(max-width: 700px) 100vw, 420px"
              loading="eager"
              fetchPriority="high"
              alt="Hermosa Beach on the Neptune board as a Pro member sees it: Moderate risk, 37% chance of unsafe bacteria levels, with the risk scale from Low to Very high, then the next three days: Monday Moderate, Tuesday Moderate, Wednesday Low."
            />
            <figcaption>Hermosa Beach · Pro view</figcaption>
          </figure>
        </div>
      </section>

      <section id="behind-the-forecast" className={`${s.band} ${s.teal}`}>
        <div className={s.inner}>
          <h2>Water changes faster than lab results arrive.</h2>
          <p className={s.lead}>Official lab testing is the gold standard, but samples are usually collected about once a week, and results take 18 to 48 hours. By the time a result is posted, it describes water that has already moved on.</p>
          <div className={s.flows}>
            <div className={`${s.flow} ${s.flowLab}`}>
              <div className={s.flowName}>Lab testing</div>
              <div className={s.flowStep}>A sample is collected, about weekly</div>
              <Arrow />
              <div className={s.flowStep}>It sits in a lab for 18–48 hours</div>
              <Arrow />
              <div className={s.flowStep}>A result is posted for water that’s already changed</div>
            </div>
            <div className={`${s.flow} ${s.flowNeptune}`}>
              <div className={s.flowName}>Neptune</div>
              <div className={s.flowStep}>Today’s ocean and atmospheric conditions come in</div>
              <Arrow />
              <div className={s.flowStep}>Our model reads them every morning</div>
              <Arrow />
              <div className={`${s.flowStep} ${s.flowResult}`}>You get a forecast for today and the next three days</div>
            </div>
          </div>
        </div>
      </section>

      <section className={`${s.band} ${s.white}`}>
        <div className={`${s.inner} ${s.splitRow}`}>
          <div className={s.splitText}>
            <h2>So we taught a model what risky water looks like.</h2>
            <p className={s.body}>It learned from years of official enterococcus lab records, the same bacteria counts health agencies use to post advisories. Each day it pairs that history with what’s happening right now at the coast.</p>
            <p className={s.body}>From there, it estimates the chance your beach exceeds <strong>{EPA_MPN_THRESHOLD} MPN/100mL</strong>, the safe-swimming threshold for ocean water. When an official test does come back, we compare it against what we predicted, so the model is always being checked against the real thing.</p>
          </div>
          <div className={s.watchCard}>
            <h3>What it watches each day</h3>
            <ul className={s.watchList}>{WATCHES.map((w) => <li key={w}>{w}</li>)}</ul>
            {/* The live model takes 112 inputs (project-neptune
                models/feature_columns.txt); about 104 are environmental, the
                rest past lab results, calendar and the beach's angle. */}
            <p className={s.watchMore}>…and over 100 environmental variables in all, including several days of history for each of these.</p>
            <p>Predictions run every day. We can only verify them on days an official test is taken.</p>
          </div>
        </div>
      </section>

      <section className={`${s.band} ${s.orange}`}>
        <div className={s.inner}>
          <h2>That chance becomes the Neptune Index.</h2>
          <p className={s.lead}>A score from 1 to 10: the chance the water is over the limit, in tens, rounded down. A 29% chance is a 2. Four bands make it easy to read at a glance.</p>
          <ul className={s.bands}>
            {RISK_TIERS.map((tier, i) => (
              <li key={tier.range} style={{ background: BAND_STYLE[i].background, color: BAND_STYLE[i].color }}>
                <strong>{BAND_STYLE[i].name}</strong><span>{tier.indexRange}</span>
              </li>
            ))}
          </ul>
          <p className={s.lead}>These are likelihoods, not measured counts. A low reading doesn’t mean the water was tested and cleared, and a high one is a reason for caution, not a closure.</p>
        </div>
      </section>

      <section className={`${s.band} ${s.white}`}>
        <div className={s.inner}>
          <aside className={s.advisory} aria-label="Official advisories">
            <svg width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 16H3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M12 10v4M12 17v.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            <div>
              <h3>Official advisories always come first.</h3>
              <p>Neptune is a forecast, not a measurement or a health authority. If an advisory or closure is posted, follow it.</p>
            </div>
          </aside>
        </div>
      </section>

      <section className={`${s.band} ${s.teal}`}>
        <div className={`${s.inner} ${s.narrow}`}>
          <h2>Questions</h2>
          <div className={s.faq}>
            {FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}<span className={s.plus} aria-hidden="true">+</span></summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
  if (process.env.NODE_ENV !== "development") return page;
  return <LocalPageEditor initialDraft={await readHowItWorksDraft()}>{page}</LocalPageEditor>;
}
