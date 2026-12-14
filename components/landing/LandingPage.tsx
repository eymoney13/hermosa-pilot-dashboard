"use client";

import { useEffect } from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { ArrowRight, Check, X } from "lucide-react";
import HeroBackdrop from "@/components/sandbox/HeroBackdrop";
import NeptuneMark from "@/components/sandbox/NeptuneMark";
import { montserrat } from "@/lib/fonts/montserrat";
import ForecastPreview from "@/components/sandbox/ForecastPreview";
import BeachFinder from "./BeachFinder";
import CheckoutReturnTracker from "@/components/CheckoutReturnTracker";
import StartCheckoutForm from "@/components/StartCheckoutForm";
import type { BeachData } from "@/lib/data";
import type { Coverage } from "@/lib/coverage";
import { PRO_PLANS, PRO_TRIAL_DAYS, type ProPlan } from "@/lib/proPlans";
import { planProperties } from "@/lib/analytics";
import s from "./LandingPage.module.css";

type Option = ProPlan | "free" | "sign_in";
type Section = "header" | "hero" | "pricing";

const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const YEARLY = PRO_PLANS.yearly;
const MONTHLY = PRO_PLANS.monthly;
// What a year costs month by month, against paying monthly.
const YEARLY_PER_MONTH = `$${(YEARLY.cents / 100 / 12).toFixed(2)}`;
const YEARLY_SAVING = Math.round((1 - YEARLY.cents / (MONTHLY.cents * 12)) * 100);

/**
 * The front door when accounts are required (lib/accessGate.ts). A signed-out
 * reader sees what Neptune is, what Pro adds, and four ways in: Pro yearly,
 * Pro monthly, a free account, or sign in. Pro leads, but the free account is
 * always in plain sight: someone on the free plan is far better than someone
 * who leaves.
 */
export default function LandingPage({ beach, coverage, checkoutReady, alertsEnabled }: {
  /** A real beach and today's forecast for it, drawn as the app draws it. null hides the comparison. */
  beach: BeachData | null;
  /** Live beach counts for the coverage section; null leaves the numbers out. */
  coverage?: Coverage | null;
  checkoutReady: boolean;
  alertsEnabled: boolean;
}) {
  useEffect(() => {
    posthog.capture("landing_viewed", { board_location: "California", checkout_ready: checkoutReady });
  }, [checkoutReady]);

  // How far down people get: "landing_section_viewed" once per section per
  // visit, when a third of it (or a third of the screen, for sections taller
  // than the screen) is in view. `position` is its order on the page, so a
  // chart can sort sections top to bottom.
  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>("main [data-track-section]")];
    if (!sections.length || typeof IntersectionObserver === "undefined") return;
    const seen = new Set<string>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const name = el.dataset.trackSection!;
        const visible = entry.intersectionRect.height;
        if (seen.has(name) || visible < Math.min(el.offsetHeight, window.innerHeight) / 3) continue;
        seen.add(name);
        observer.unobserve(el);
        posthog.capture("landing_section_viewed", { board_location: "California", section: name, position: sections.indexOf(el) + 1 });
      }
    }, { threshold: [0, 0.1, 0.2, 0.35, 0.5, 0.75, 1] });
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Every button and link on the page carries data-track (what it is) and sits
  // inside a data-track-section (where it is). One capture-phase listener turns
  // each click into a single "landing_clicked" event, so one chart broken down
  // by `button` shows everything people click. The older per-purpose events
  // (landing_cta_clicked, pro_cta_clicked, ...) still fire alongside it.
  const trackClick = (e: React.MouseEvent<HTMLElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-track]");
    if (!el) return;
    const details = el.tagName === "SUMMARY" ? el.closest("details") : null;
    posthog.capture("landing_clicked", {
      board_location: "California",
      button: el.dataset.track,
      section: el.closest<HTMLElement>("[data-track-section]")?.dataset.trackSection ?? null,
      // FAQ questions: whether this click opened the answer (true) or closed it.
      ...(details ? { faq_opened: !details.open } : {}),
    });
  };

  const track = (option: Option, section: Section) => {
    posthog.capture("landing_cta_clicked", { board_location: "California", option, section });
    if (option === "monthly" || option === "yearly") {
      posthog.capture("pro_cta_clicked", { board_location: "California", cta_location: "landing", page_context: "landing", trial_days: PRO_TRIAL_DAYS, ...planProperties(option) });
    }
  };

  // Straight to Stripe (StartCheckoutForm), not via the /pro/start page.
  const proButton = (plan: ProPlan, section: Section, className: string, label = `Start ${PRO_TRIAL_DAYS}-day free trial`) => checkoutReady
    ? <StartCheckoutForm plan={plan} entry="landing" className={className} dataTrack={plan === "yearly" ? "Pro Yearly" : "Pro Monthly"} onClick={() => track(plan, section)}>{label} <ArrowRight size={18} aria-hidden="true" /></StartCheckoutForm>
    : <span className={`${className} ${s.disabled}`} aria-disabled="true">Pro checkout opens soon</span>;
  const freeButton = (section: Section, className: string, label = "Create free account") =>
    <Link className={className} href="/sign-up" data-track="Free account" onClick={() => track("free", section)}>{label}</Link>;

  return (
    <main className={`${s.root} ${montserrat.variable}`} onClickCapture={trackClick}>
      <CheckoutReturnTracker returnedTo="landing" />
      <header className={s.header} data-track-section="header">
        <span className={s.brand}><NeptuneMark className={s.brandMark} /><span>NEPTUNE</span></span>
        <Link className={s.signIn} href="/sign-in" data-track="Sign in" onClick={() => track("sign_in", "header")}>Sign in</Link>
      </header>

      {/* 1. What it is, and the two ways in. */}
      <section className={s.hero} aria-labelledby="landing-title" data-track-section="hero">
        <HeroBackdrop />
        <h1 id="landing-title" className={s.heroTitle}>How’s today’s water quality?</h1>
        <p className={s.heroText}>Neptune predicts the bacteria risk at your beach every day so you know what you’re getting into.</p>
        <div className={s.heroActions}>
          {/* Straight to Stripe on yearly, the best value; checkout carries a
              "Switch to monthly" link (startPurchase). Without checkout, down
              to the plans instead. */}
          {checkoutReady
            ? <StartCheckoutForm plan="yearly" entry="landing" className={s.heroPrimary} dataTrack="Try Pro free (Yearly)" onClick={() => track("yearly", "hero")}>Try Pro free for {PRO_TRIAL_DAYS} days <ArrowRight size={18} aria-hidden="true" /></StartCheckoutForm>
            : <a className={s.heroPrimary} href="#pricing" data-track="See plans">See plans <ArrowRight size={18} aria-hidden="true" /></a>}
        </div>
        {/* A quiet text link, so the free account is there without competing with Pro. */}
        <Link className={s.heroFreeLink} href="/sign-up" data-track="Free account" onClick={() => track("free", "hero")}>Or create a Neptune free account <span aria-hidden="true">→</span></Link>
        <p className={s.heroCoverage}>{coverage
          ? <>Bacteria forecasts at {coverage.forecast} California beaches{coverage.outlook ? <>, outlooks at {coverage.outlook} more</> : null}.</>
          : "California beaches only, for now."}</p>
      </section>

      {/* 2. What Pro adds, shown rather than told. */}
      {beach && (
        <section className={s.section} aria-label="Free and Pro, side by side" data-track-section="sample_cards">
          <div className={s.previews}>
            <PreviewCard beach={beach} plan="free" />
            <PreviewCard beach={beach} plan="pro" />
          </div>
        </section>
      )}

      {/* 2b. "Check if we have your beach": a city search over every forecast and outlook beach. */}
      {coverage && (
        <CoverageSection coverage={coverage} />
      )}

      {/* 3. Free vs Pro, feature by feature. Matches what is actually locked. */}
      <section className={`${s.section} ${s.compareSection}`} aria-labelledby="compare-title" data-track-section="free_vs_pro">
        <h2 id="compare-title" className={s.sectionTitle}>Free vs Pro</h2>
        <table className={s.compare}>
          <thead>
            <tr><th scope="col"><span className={s.srOnly}>Feature</span></th><th scope="col">Free</th><th scope="col" className={s.proCol}>Pro</th></tr>
          </thead>
          <tbody>
            <Row icon="🦠" label="Today’s bacteria forecast" detail={coverage ? `All ${coverage.forecast} forecast beaches` : "Every forecast beach"} free={true} pro={true} />
            <Row icon="🗺️" label="Map, search and lab samples" detail="Find any beach and its latest results" free={true} pro={true} />
            <Row icon="📅" label="3-day forecast" detail="Plan ahead and pick your day" free={false} pro={true} />
            <Row icon="🔍" label="What’s affecting the water quality" detail="See the top 3 factors raising or lowering risk" free="Today" pro="Today + 3 days" />
            <Row icon="⭐" label="Saved beaches" detail="Your spots, one tap away" free="1 beach" pro="Unlimited" />
            {alertsEnabled && <Row icon="🔔" label="Bacteria email alerts" detail="Hear when risk rises" free="1 beach" pro="Unlimited" />}
          </tbody>
        </table>
      </section>

      {/* 4. The plans. Yearly in the middle and highlighted; free in plain sight. */}
      <section id="pricing" className={`${s.section} ${s.pricingSection}`} aria-labelledby="pricing-title" data-track-section="plans">
        <p className={s.eyebrow}>Choose your plan</p>
        <h2 id="pricing-title" className={s.sectionTitle}>Try Pro free for {PRO_TRIAL_DAYS} days.</h2>
        <p className={s.sectionLead}>Cancel anytime before your trial ends and you won’t be charged.</p>
        <div className={s.plans}>
          <article className={s.plan} aria-labelledby="plan-monthly">
            <h3 id="plan-monthly" className={s.planName}>Pro Monthly</h3>
            <p className={s.planPrice}><strong>{dollars(MONTHLY.cents)}</strong><span>/month</span></p>
            <p className={s.planSub}>{PRO_TRIAL_DAYS} days free first</p>
            <ul className={s.planList}>
              <li><Check size={16} aria-hidden="true" />Today’s forecast</li>
              <li><Check size={16} aria-hidden="true" />3-day forecast</li>
              <li><Check size={16} aria-hidden="true" />What’s affecting the water quality</li>
              <li><Check size={16} aria-hidden="true" />Unlimited saved beaches</li>
              {alertsEnabled && <li><Check size={16} aria-hidden="true" />Alerts for all your beaches</li>}
            </ul>
            {proButton("monthly", "pricing", s.planCta)}
          </article>
          <article id="plan-yearly-card" className={`${s.plan} ${s.planFeatured}`} aria-labelledby="plan-yearly">
            <p className={s.badge}>Best value · Save {YEARLY_SAVING}%</p>
            <h3 id="plan-yearly" className={s.planName}>Pro Yearly</h3>
            <p className={s.planPrice}><strong>{dollars(YEARLY.cents)}</strong><span>/year</span></p>
            <p className={s.planSub}>Just {YEARLY_PER_MONTH} a month · {PRO_TRIAL_DAYS} days free first</p>
            <ul className={s.planList}>
              <li><Check size={16} aria-hidden="true" />Today’s forecast</li>
              <li><Check size={16} aria-hidden="true" />3-day forecast</li>
              <li><Check size={16} aria-hidden="true" />What’s affecting the water quality</li>
              <li><Check size={16} aria-hidden="true" />Unlimited saved beaches</li>
              {alertsEnabled && <li><Check size={16} aria-hidden="true" />Alerts for all your beaches</li>}
            </ul>
            {proButton("yearly", "pricing", s.planCtaPrimary)}
          </article>
          <article className={s.plan} aria-labelledby="plan-free">
            {/* No plan name: "Free" is both. Pushed down to line up with the Pro prices. */}
            <h3 id="plan-free" className={`${s.planPrice} ${s.planPriceOnly}`}><strong>Free</strong></h3>
            <p className={s.planSub}>No card needed</p>
            <ul className={s.planList}>
              <li><Check size={16} aria-hidden="true" />Today’s forecast</li>
              <li><X size={16} strokeWidth={2.75} className={s.no} aria-label="Not included" />3-day forecast</li>
              <li><Check size={16} aria-hidden="true" />What’s affecting the water quality</li>
              <li><X size={16} strokeWidth={2.75} className={s.no} aria-label="Not included" />Unlimited saved beaches</li>
              {alertsEnabled && <li><X size={16} strokeWidth={2.75} className={s.no} aria-label="Not included" />Alerts for all your beaches</li>}
            </ul>
            {freeButton("pricing", s.planCta)}
          </article>
        </div>
        <p className={s.reassure}>Covers California beaches only · {PRO_TRIAL_DAYS} days free · Cancel anytime before it ends and you won’t be charged · Secure checkout by Stripe</p>
        <p className={s.signInLine}>Already have an account? <Link href="/sign-in" data-track="Sign in" onClick={() => track("sign_in", "pricing")}>Sign in</Link></p>
      </section>

      {/* 5. Why believe it. */}
      <section className={s.section} aria-labelledby="how-title" data-track-section="how_it_works">
        <p className={s.eyebrow}>How it works</p>
        <h2 id="how-title" className={s.sectionTitle}>A forecast, not a days-old sample.</h2>
        <ol className={s.steps}>
          <li><strong>Ocean and weather data</strong><span>Rain, tides, waves and other ocean and weather conditions at each beach, every day.</span></li>
          <li><strong>A model trained on lab results</strong><span>Official bacteria lab results teach it what drives risk at each spot.</span></li>
          <li><strong>Today’s risk, every morning</strong><span>A clear Low, Moderate or High for every forecast beach, before you head out.</span></li>
        </ol>
        <p className={s.footnote}>Predictions complement lab testing. Always follow official beach advisories. <Link href="/california/how-it-works" data-track="How Neptune works">How Neptune works</Link></p>
      </section>

      {/* 6. The questions that stop people. */}
      <section className={s.section} aria-labelledby="faq-title" data-track-section="faq">
        <h2 id="faq-title" className={s.sectionTitle}>Questions</h2>
        <div className={s.faq}>
          <details><summary data-track="FAQ: What do I get for free?">What do I get for free?</summary><p>Today’s bacteria forecast for every forecast beach, water quality outlooks, the map and search, the latest lab samples, and one saved beach. A free account just needs an email.</p></details>
          <details><summary data-track="FAQ: How does the free trial work?">How does the free trial work?</summary><p>Pro is free for your first {PRO_TRIAL_DAYS} days. We ask for a card at checkout but don’t charge it until the trial ends. Cancel anytime before then from Manage Pro and you won’t pay anything.</p></details>
          <details><summary data-track="FAQ: Can I cancel anytime?">Can I cancel anytime?</summary><p>Yes. Cancel from Manage Pro in your account whenever you like. You keep Pro until the end of the period you’ve paid for.</p></details>
          <details><summary data-track="FAQ: Does this replace official beach advisories?">Does this replace official beach advisories?</summary><p>No. Neptune predicts bacteria risk from ocean and weather conditions; it complements lab testing. Always follow posted closures and official advisories.</p></details>
          <details><summary data-track="FAQ: Which beaches are covered?">Which beaches are covered?</summary><p>California beaches only, for now: along the coast from San Diego to the Bay Area.{coverage ? ` ${coverage.forecast} beaches have a bacteria forecast${coverage.outlook ? `, and ${coverage.outlook} more have a water quality outlook` : ""}.` : ""} More forecasts are added as people request them.</p></details>
          <details><summary data-track="FAQ: What’s the difference between a forecast and an outlook?">What’s the difference between a forecast and an outlook?</summary><p>A forecast is Neptune’s prediction: our model, trained on official lab results at that beach, gives the chance of unsafe bacteria today and for the next 3 days. An outlook shows the conditions that drive bacteria at a beach we don’t forecast yet, like rain, tides and waves, along with its latest lab results. It doesn’t predict bacteria levels. Want a forecast at your beach? Request one from its outlook page.</p></details>
        </div>
        <p className={s.footnote}><Link href="/faq" data-track="More questions">More questions</Link></p>
      </section>

      <footer className={s.footer} data-track-section="footer">
        {/* Opens the reader's email app, addressed to both founders. */}
        <a className={s.contact} data-track="Contact us" href="mailto:ethan@projectneptune.co,max@projectneptune.co" onClick={() => posthog.capture("landing_contact_clicked", { board_location: "California" })}>Contact us</a>
        <nav aria-label="More from Neptune">
          <Link href="/california/how-it-works" data-track="How it works">How it works</Link>
          <Link href="/california/stories" data-track="Why it matters">Why it matters</Link>
          <Link href="/california/team" data-track="Our team">Our team</Link>
          <Link href="/faq" data-track="FAQ">FAQ</Link>
          <Link href="/california/privacy" data-track="Privacy">Privacy</Link>
          <Link href="/california/terms" data-track="Terms">Terms</Link>
        </nav>
        <small>Forecasts are estimates based on environmental data. For official beach advisories, check your local or state public health agency.</small>
      </footer>
    </main>
  );
}

function CoverageSection({ coverage }: { coverage: Coverage }) {
  return (
    <section className={s.section} aria-labelledby="coverage-title" data-track-section="beach_search">
      <h2 id="coverage-title" className={s.sectionTitle}>Check if we have your beach</h2>
      <BeachFinder beaches={coverage.beaches} />
    </section>
  );
}

function Row({ icon, label, detail, free, pro }: { icon: string; label: string; detail: string; free: boolean | string; pro: boolean | string }) {
  const cell = (value: boolean | string, isPro: boolean) => typeof value === "string"
    ? <span className={s.cellText}>{value}</span>
    : value ? <Check size={20} className={isPro ? s.yesPro : s.yes} aria-label="Included" /> : <X size={20} strokeWidth={2.75} className={s.no} aria-label="Not included" />;
  return (
    <tr>
      <th scope="row"><span className={s.rowIcon} aria-hidden="true">{icon}</span><span><strong>{label}</strong><small>{detail}</small></span></th>
      <td>{cell(free, false)}</td>
      <td className={s.proCol}>{cell(pro, true)}</td>
    </tr>
  );
}

// Today's real forecast for one beach, as Free shows it and as Pro shows it.
function PreviewCard({ beach, plan }: { beach: BeachData; plan: "free" | "pro" }) {
  const pro = plan === "pro";
  const date = new Date(`${beach.predictionDate}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
  return (
    <figure className={`${s.preview} ${pro ? s.previewPro : ""}`} aria-label={`${beach.name} today on ${pro ? "Neptune Pro" : "Neptune Free"}`}>
      <figcaption className={s.previewTag}>{pro ? "Neptune Pro" : "Free"}</figcaption>
      <p className={s.previewBeach}>{beach.name}<span>{date}</span></p>
      <ForecastPreview beach={beach} locked={!pro} />
    </figure>
  );
}
