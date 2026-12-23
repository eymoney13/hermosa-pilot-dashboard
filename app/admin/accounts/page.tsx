import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { loadAccountSummary } from "@/lib/adminAccounts";
import { ACCOUNT_TIERS, UNTRACKED_SOURCE, isAdmin, summarizeAccounts, type Account, type AccountSummary, type AccountTier } from "@/lib/accountSummary";
import { formatDollars } from "@/lib/proPlans";
import { mrrHistory, type MrrMonth } from "@/lib/mrrHistory";
import { montserrat } from "@/lib/fonts/montserrat";
import type { CancellationResponse } from "@/lib/cancellationFeedback";

// Every account, free and paid, in one place. Only the addresses in
// lib/accountSummary.ts (or NEPTUNE_ADMIN_EMAILS) can open it; everyone else
// gets a 404, so the page does not even admit it exists.

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Accounts · Neptune admin",
  robots: { index: false, follow: false },
};

const TIER_LABEL: Record<AccountTier, string> = {
  free: "Free", trial: "Pro trial", monthly: "Pro monthly", yearly: "Pro yearly", promo: "Pro free (promo)", ended: "Pro ended",
};
const TIER_STYLE: Record<AccountTier, string> = {
  free: "bg-gray-100 text-gray-700",
  trial: "bg-amber-50 text-amber-800",
  monthly: "bg-[#e3f1f1] text-[#1f6366]",
  yearly: "bg-[#2c8487] text-white",
  promo: "bg-violet-50 text-violet-800",
  ended: "bg-red-50 text-red-700",
};

const dateFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const fmtDate = (v: number | string | null) => (v == null ? "—" : dateFmt.format(new Date(v)));
/** "$1,234" or "$1,234.50": formatDollars has no thousands separator. */
const money = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
const fmtTime = (v: number | null) => (v == null ? "—" : timeFmt.format(new Date(v)));

export default async function AdminAccountsPage({ searchParams }: {
  searchParams: Promise<{ show?: string; q?: string; code?: string; preview?: string }>;
}) {
  const query = await searchParams;
  let summary: AccountSummary;
  let discountsKnown = true;
  let revenue: { netCents: number; refundedCents: number; payments: number } | null = null;
  let mrrMonths: MrrMonth[] | null = null;
  let cancellations: CancellationResponse[] | null = null;
  if (process.env.NODE_ENV === "development" && query.preview === "sample") {
    summary = sampleSummary();
    revenue = { netCents: 61_500, refundedCents: 2_000, payments: 31 };
    mrrMonths = sampleMrr(summary.generatedAt);
    cancellations = sampleCancellations(summary);
  } else {
    if (!isClerkConfigured()) notFound();
    const user = await currentUser();
    if (!user) redirect("/sign-in?next=/admin/accounts");
    const verified = user.emailAddresses.filter((e) => e.verification?.status === "verified").map((e) => e.emailAddress);
    if (!isAdmin(verified)) notFound();
    ({ summary, discountsKnown, revenue, mrrMonths, cancellations } = await loadAccountSummary());
  }

  const show = ACCOUNT_TIERS.includes(query.show as AccountTier) ? (query.show as AccountTier) : null;
  const q = query.q?.trim().toLowerCase() ?? "";
  const code = summary.codes.some((c) => c.code === query.code) ? query.code! : null;
  const rows = summary.accounts.filter((a) =>
    (!show || a.tier === show) && (!code || a.codesUsed.includes(code)) &&
    (!q || a.email?.toLowerCase().includes(q) || a.name?.toLowerCase().includes(q)));
  const { totals } = summary;
  const href = (next: AccountTier | null, nextCode: string | null = code) => {
    const p = new URLSearchParams();
    if (next) p.set("show", next);
    if (nextCode) p.set("code", nextCode);
    if (q) p.set("q", q);
    if (query.preview) p.set("preview", query.preview);
    const s = p.toString();
    return `/admin/accounts${s ? `?${s}` : ""}`;
  };
  const peak = Math.max(1, ...summary.daily.map((d) => d.free + d.pro));
  const last7 = summary.daily.slice(-7).reduce((n, d) => n + d.free + d.pro, 0);
  const today = summary.daily.at(-1)!;

  return (
    <main className={`${montserrat.className} min-h-screen bg-gray-50 px-4 py-8 text-gray-900 sm:px-8`}>
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2c8487]">Neptune admin</p>
            <h1 className="text-2xl font-bold">Accounts</h1>
          </div>
          <p className="text-xs text-gray-500">Live from Clerk and Stripe records · {fmtTime(summary.generatedAt)} PT</p>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="All accounts" value={totals.all} note={`${today.free + today.pro} today · ${last7} this week`} />
          <Stat label="Free" value={totals.free} note={totals.ended ? `+${totals.ended} former Pro` : "never had Pro"} />
          <Stat label="Paying" value={totals.paying} note={`${totals.monthly} monthly · ${totals.yearly} yearly`} accent />
          <Stat label="Pro (incl. trials)" value={totals.pro} note={`${totals.trial} on trial${totals.promo ? ` · ${totals.promo} promo` : ""}${totals.cancelling ? ` · ${totals.cancelling} cancelling` : ""}`} accent />
        </section>
        <dl className="mt-3 space-y-1 text-sm text-gray-600">
          <div>
            <dt className="inline">Monthly recurring revenue: </dt>
            <dd className="inline"><strong className="text-gray-900">{money(summary.mrrCents)}</strong>
              <span className="text-gray-500"> (paying subscribers after promo discounts, yearly counted as a twelfth; trials and free promos not included)</span></dd>
          </div>
          <div>
            <dt className="inline">Total revenue: </dt>
            <dd className="inline">
              {revenue ? <>
                <strong className="text-gray-900">{money(revenue.netCents)}</strong>
                <span className="text-gray-500"> (all payments collected to date: {revenue.payments.toLocaleString()} payment{revenue.payments === 1 ? "" : "s"}{revenue.refundedCents ? `, after ${money(revenue.refundedCents)} refunded` : ""}; before Stripe fees)</span>
              </> : <span className="text-amber-700">couldn&apos;t reach Stripe, reload to try again</span>}
            </dd>
          </div>
        </dl>
        {!discountsKnown && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Couldn&apos;t reach Stripe, so promo codes aren&apos;t shown: someone on a free promo code may be listed as Pro yearly or monthly. Reload to try again.
          </p>
        )}

        {mrrMonths && <MrrChart months={mrrMonths} />}

        <section className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold">New accounts per day, last 30 days</h2>
            <p className="flex gap-4 text-xs text-gray-600">
              <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#2c8487]" /> Pro or trial now</span>
              <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-gray-300" /> Free now</span>
            </p>
          </div>
          {/* Each day shows its total above the bar; hovering (or tapping) shows the split. */}
          <div className="mt-8 flex h-40 items-end gap-[3px]">
            {summary.daily.map((d, i) => {
              const total = d.free + d.pro;
              const label = `${fmtDate(`${d.day}T12:00:00`)}: ${total} new account${total === 1 ? "" : "s"}, ${d.pro} Pro or trial, ${d.free} free`;
              // Keep the tooltip on screen at the chart's edges.
              const align = i < 4 ? "left-0" : i > summary.daily.length - 5 ? "right-0" : "left-1/2 -translate-x-1/2";
              return (
                <div key={d.day} tabIndex={0} aria-label={label} className="group relative flex h-full flex-1 cursor-default flex-col justify-end rounded-sm outline-none hover:bg-gray-100 focus:bg-gray-100">
                  {total > 0 && (
                    <span className="mb-0.5 text-center text-[11px] font-semibold leading-none text-gray-700">{total}</span>
                  )}
                  {d.pro > 0 && <div className="w-full rounded-t-sm bg-[#2c8487] group-hover:bg-[#1f6366]" style={{ height: `${(d.pro / peak) * 85}%` }} />}
                  {d.free > 0 && <div className={`w-full bg-gray-300 group-hover:bg-gray-400 ${d.pro ? "" : "rounded-t-sm"}`} style={{ height: `${(d.free / peak) * 85}%` }} />}
                  <div className={`pointer-events-none absolute bottom-full z-10 mb-2 hidden w-max rounded-lg bg-gray-900 px-3 py-2 text-xs text-white shadow-lg group-hover:block group-focus:block ${align}`}>
                    <p className="font-semibold">{fmtDate(`${d.day}T12:00:00`)}</p>
                    <p className="mt-1">{total} new account{total === 1 ? "" : "s"}</p>
                    <p className="mt-0.5 flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-[#5fb8bb]" /> {d.pro} Pro or trial</p>
                    <p className="flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-gray-300" /> {d.free} free</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-gray-500">
            <span>{fmtDate(`${summary.daily[0].day}T12:00:00`)}</span>
            <span>peak {peak}/day</span>
            <span>Today</span>
          </div>
        </section>

        <section className="mt-6 rounded-xl border border-gray-200 bg-white">
          {code && (
            <p className="flex items-center justify-between gap-2 border-b border-gray-200 bg-violet-50 px-4 py-2 text-sm text-violet-900">
              <span>Showing accounts that used <strong>{code}</strong></span>
              <Link href={href(show, null)} className="text-xs font-semibold underline">Clear</Link>
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4">
            <nav className="flex flex-wrap gap-1.5 text-xs font-semibold">
              <FilterLink href={href(null)} active={!show}>All {totals.all}</FilterLink>
              {ACCOUNT_TIERS.filter((t) => t !== "promo" || totals.promo > 0).map((t) => (
                <FilterLink key={t} href={href(t)} active={show === t}>{TIER_LABEL[t]} {totals[t]}</FilterLink>
              ))}
            </nav>
            <form className="flex gap-2" action="/admin/accounts">
              {show && <input type="hidden" name="show" value={show} />}
              {code && <input type="hidden" name="code" value={code} />}
              {query.preview && <input type="hidden" name="preview" value={query.preview} />}
              <input name="q" defaultValue={query.q ?? ""} placeholder="Search email or name" className="w-52 rounded-lg border border-gray-300 px-3 py-1.5 text-sm" />
              <button className="rounded-lg bg-[#2c8487] px-3 py-1.5 text-sm font-semibold text-white">Search</button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Account</th>
                  <th className="px-4 py-2 font-semibold">Plan</th>
                  <th className="px-4 py-2 font-semibold">Signed up</th>
                  <th className="px-4 py-2 font-semibold">Last active</th>
                  <th className="px-4 py-2 font-semibold">Pro since</th>
                  <th className="px-4 py-2 font-semibold">Trial ends / renews</th>
                  <th className="px-4 py-2 font-semibold">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((a) => (
                  <tr key={a.id} className="hover:bg-gray-50">
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{a.email ?? "(no email)"}</div>
                      {a.name && <div className="text-xs text-gray-500">{a.name}</div>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TIER_STYLE[a.tier]}`}>{TIER_LABEL[a.tier]}</span>
                      {(a.canceledAt || (a.accessEndsAt && a.tier !== "ended")) && (
                        <div className="mt-1 text-xs font-semibold text-red-600">
                          {a.canceledAt ? `Cancelled ${fmtDate(a.canceledAt)}` : "Cancelled"}
                          {a.tier !== "ended" && a.tier !== "free" && a.accessEndsAt && <span className="font-normal text-gray-600"> · Pro until {fmtDate(a.accessEndsAt)}</span>}
                        </div>
                      )}
                      {a.status === "past_due" && <span className="ml-1 text-xs font-semibold text-red-600">payment failing</span>}
                      {a.codesUsed.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {a.codesUsed.map((c) => (
                            <span key={c} className="rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800">used {c}</span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(a.createdAt)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{fmtDate(a.lastActiveAt)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{fmtDate(a.proSince)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">
                      {a.tier === "free" ? "—"
                        : a.accessEndsAt && a.tier !== "ended" ? `ends ${fmtDate(a.accessEndsAt)}, won't renew`
                        : a.tier === "promo" ? (a.discountEndsAt ? `free until ${fmtDate(a.discountEndsAt)}` : "free, no end date")
                        : fmtDate(a.periodEnd)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-gray-600"><PriceCell account={a} /></td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">No accounts match.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <section className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold">Sign-ups by source</h2>
          <p className="mt-0.5 text-xs text-gray-500">The utm_source on the first link each account&rsquo;s browser arrived from (?utm_source=e01). &ldquo;none&rdquo; means it had none.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="py-1.5 pr-4 font-semibold">Source</th>
                  <th className="py-1.5 pr-4 font-semibold">Sign-ups</th>
                  <th className="py-1.5 pr-4 font-semibold">Pro now</th>
                  <th className="py-1.5 pr-4 font-semibold">Paying</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {summary.sources.map((src) => (
                  <tr key={src.source} className={src.source === UNTRACKED_SOURCE ? "text-gray-500" : ""}>
                    <td className="py-2 pr-4"><span className="rounded bg-teal-50 px-1.5 py-0.5 text-xs font-semibold text-[#1f6366]">{src.source}</span></td>
                    <td className="py-2 pr-4 font-semibold">{src.accounts}</td>
                    <td className="py-2 pr-4 text-[#1f6366]">{src.pro}{src.accounts ? <span className="text-gray-500"> ({Math.round((src.pro / src.accounts) * 100)}%)</span> : null}</td>
                    <td className="py-2 pr-4">{src.paying}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {summary.codes.length > 0 && (
          <section className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
            <h2 className="text-sm font-bold">Promo codes</h2>
            <p className="mt-0.5 text-xs text-gray-500">Everyone who has used each code, and where they are now. Click a code to list them.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="py-1.5 pr-4 font-semibold">Code</th>
                    <th className="py-1.5 pr-4 font-semibold">Used by</th>
                    <th className="py-1.5 pr-4 font-semibold">Still free</th>
                    <th className="py-1.5 pr-4 font-semibold">Now paying</th>
                    <th className="py-1.5 pr-4 font-semibold">Left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {summary.codes.map((c) => (
                    <tr key={c.code} className={code === c.code ? "bg-violet-50" : ""}>
                      <td className="py-2 pr-4">
                        <Link href={href(show, code === c.code ? null : c.code)} className="rounded bg-violet-50 px-1.5 py-0.5 text-xs font-semibold text-violet-800 hover:bg-violet-100">{c.code}</Link>
                      </td>
                      <td className="py-2 pr-4 font-semibold">{c.accounts}</td>
                      <td className="py-2 pr-4">{c.free}</td>
                      <td className="py-2 pr-4 text-[#1f6366]">{c.paying}{c.accounts ? <span className="text-gray-500"> ({Math.round((c.paying / c.accounts) * 100)}%)</span> : null}</td>
                      <td className="py-2 pr-4 text-gray-600">{c.left}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <CancellationReasons responses={cancellations} accounts={summary.accounts} />

        <p className="mt-4 text-xs text-gray-500">
          Days are Pacific time. A paid checkout whose buyer has not created their account yet is not listed until they do.
          <Link href="/california" className="ml-2 underline">Back to the app</Link>
        </p>
      </div>
    </main>
  );
}

function PriceCell({ account: a }: { account: Account }) {
  if (a.tier === "free" || a.tier === "ended") return <>—</>;
  const per = a.plan === "yearly" ? "/yr" : "/mo";
  const code = a.promoCode && <span className="ml-1 rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800">{a.promoCode}</span>;
  if (a.tier === "promo") return <><span className="font-semibold text-violet-800">$0</span>{code}</>;
  if (a.priceCents == null) return <>—</>;
  if (a.effectivePriceCents != null && a.effectivePriceCents !== a.priceCents) {
    return <><s className="text-gray-400">{formatDollars(a.priceCents)}</s> {formatDollars(a.effectivePriceCents)}{per}{code}</>;
  }
  return <>{formatDollars(a.priceCents)}{per}</>;
}

const MRR_COLORS = { retained: "bg-[#5b8def]", new: "bg-[#6cc56c]", lost: "bg-[#e5636a]" };

/** Stacked monthly MRR: last month's MRR still here, new MRR on top, lost MRR below the line. */
function MrrChart({ months }: { months: MrrMonth[] }) {
  const current = months.at(-1)!;
  const previous = months.at(-2);
  const change = previous && previous.mrrCents > 0 ? Math.round(((current.mrrCents - previous.mrrCents) / previous.mrrCents) * 100) : null;
  const top = Math.max(1, ...months.map((m) => m.retainedCents + m.newCents));
  const bottom = Math.max(...months.map((m) => m.lostCents), 0);
  const upH = 160;
  const downH = bottom ? Math.max(24, Math.round((bottom / top) * upH)) : 0;
  const scale = upH / top;
  return (
    <section className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h2 className="text-sm font-bold">MRR</h2>
        <p className="text-2xl font-bold">{money(current.mrrCents)}</p>
        {change !== null && (
          <p className={`text-sm font-semibold ${change >= 0 ? "text-green-600" : "text-red-600"}`}>
            {change >= 0 ? "↗" : "↘"} {Math.abs(change)}% <span className="font-normal text-gray-500">vs previous month</span>
          </p>
        )}
      </div>
      <p className="mt-2 flex flex-wrap gap-2 text-xs text-gray-700">
        {([["retained", "Prior month"], ["new", "New MRR"], ["lost", "Lost MRR"]] as const).map(([k, label]) => (
          <span key={k} className="flex items-center gap-1.5 rounded border border-gray-200 px-2 py-0.5"><i className={`inline-block h-2.5 w-2.5 rounded-sm ${MRR_COLORS[k]}`} />{label}</span>
        ))}
      </p>
      <div className="mt-8 flex gap-2 sm:gap-4">
        {months.map((m, i) => {
          const align = i < 2 ? "left-0" : i > months.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
          return (
            <div key={m.key} tabIndex={0} aria-label={`${m.label}: MRR ${money(m.mrrCents)}, new ${money(m.newCents)}, lost ${money(m.lostCents)}`}
              className="group relative flex flex-1 flex-col items-center outline-none">
              <div className="flex w-full max-w-14 flex-col justify-end" style={{ height: upH }}>
                {m.newCents > 0 && <div className={`w-full rounded-t-sm ${MRR_COLORS.new} group-hover:brightness-90`} style={{ height: m.newCents * scale }} />}
                {m.retainedCents > 0 && <div className={`w-full ${m.newCents ? "" : "rounded-t-sm"} ${MRR_COLORS.retained} group-hover:brightness-90`} style={{ height: m.retainedCents * scale }} />}
              </div>
              <div className="w-full border-t border-gray-300" />
              {downH > 0 && (
                <div className="flex w-full max-w-14 flex-col" style={{ height: downH }}>
                  {m.lostCents > 0 && <div className={`w-full rounded-b-sm ${MRR_COLORS.lost} group-hover:brightness-90`} style={{ height: Math.max(2, m.lostCents * scale) }} />}
                </div>
              )}
              <p className="mt-1 text-[11px] text-gray-500">{m.label}{m.partial ? "*" : ""}</p>
              <div className={`pointer-events-none absolute bottom-full z-10 mb-2 hidden w-max rounded-lg bg-gray-900 px-3 py-2 text-xs text-white shadow-lg group-hover:block group-focus:block ${align}`}>
                <p className="font-semibold">{m.label}{m.partial ? " (so far)" : ""}: {money(m.mrrCents)}</p>
                <p className="mt-1 flex items-center gap-1.5"><i className={`inline-block h-2 w-2 rounded-sm ${MRR_COLORS.retained}`} /> Prior month {money(m.retainedCents)}</p>
                <p className="flex items-center gap-1.5"><i className={`inline-block h-2 w-2 rounded-sm ${MRR_COLORS.new}`} /> New +{money(m.newCents)}</p>
                <p className="flex items-center gap-1.5"><i className={`inline-block h-2 w-2 rounded-sm ${MRR_COLORS.lost}`} /> Lost −{money(m.lostCents)}</p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-gray-500">
        From paid Stripe bills: each bill counts for the period it paid for, a yearly bill as a twelfth per month. Trials and free promo months add nothing until they pay. *This month so far.
      </p>
    </section>
  );
}

/** Answers from the /pro/cancel page. Every field there is optional. */
function CancellationReasons({ responses, accounts }: { responses: CancellationResponse[] | null; accounts: Account[] }) {
  if (responses === null) {
    return <p className="mt-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Couldn&apos;t load cancellation reasons. Reload to try again.</p>;
  }
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const beach = responses.filter((r) => r.noForecastAtBeach).length;
  const price = responses.filter((r) => r.tooExpensive).length;
  const comments = responses.filter((r) => r.comment).length;
  return (
    <section className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
      <h2 className="text-sm font-bold">Why people cancel</h2>
      <p className="mt-0.5 text-xs text-gray-500">Answers from the cancel page, newest first. All questions are optional, so one person can tick both boxes or neither.</p>
      {responses.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">No answers yet.</p>
      ) : <>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <MiniStat label="Responses" value={responses.length} />
          <MiniStat label="No forecast at their beach" value={beach} of={responses.length} />
          <MiniStat label="Too expensive" value={price} of={responses.length} />
          <MiniStat label="Wrote a reason" value={comments} of={responses.length} />
        </div>
        <div className="mt-4 max-h-96 overflow-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="sticky top-0 bg-white text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="py-1.5 pr-4 font-semibold">Date</th>
                <th className="py-1.5 pr-4 font-semibold">Account</th>
                <th className="py-1.5 pr-4 font-semibold">Reasons</th>
                <th className="py-1.5 pr-4 font-semibold">In their words</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {responses.map((r) => {
                const a = byId.get(r.clerkUserId);
                return (
                  <tr key={r.id} className="align-top">
                    <td className="py-2 pr-4 whitespace-nowrap text-gray-600">{fmtDate(r.createdAt)}</td>
                    <td className="py-2 pr-4">
                      <div className="font-medium">{a?.email ?? "(deleted account)"}</div>
                      {a && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TIER_STYLE[a.tier]}`}>{TIER_LABEL[a.tier]}</span>}
                    </td>
                    <td className="py-2 pr-4">
                      <div className="flex flex-wrap gap-1">
                        {r.noForecastAtBeach && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">No forecast at my beach</span>}
                        {r.tooExpensive && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">Too expensive</span>}
                        {!r.noForecastAtBeach && !r.tooExpensive && <span className="text-gray-400">—</span>}
                      </div>
                    </td>
                    <td className="py-2 pr-4 whitespace-pre-wrap text-gray-700">{r.comment ?? <span className="text-gray-400">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>}
    </section>
  );
}

function MiniStat({ label, value, of }: { label: string; value: number; of?: number }) {
  return (
    <div className="rounded-lg border border-gray-200 p-3">
      <p className="text-xs font-semibold text-gray-600">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value.toLocaleString()}
        {of ? <span className="ml-1 text-sm font-normal text-gray-500">{Math.round((value / of) * 100)}%</span> : null}</p>
    </div>
  );
}

function Stat({ label, value, note, accent = false }: { label: string; value: number; note: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${accent ? "border-[#2c8487]/30 bg-[#f1f8f8]" : "border-gray-200 bg-white"}`}>
      <p className="text-xs font-semibold text-gray-600">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${accent ? "text-[#1f6366]" : ""}`}>{value.toLocaleString()}</p>
      <p className="mt-1 text-xs text-gray-500">{note}</p>
    </div>
  );
}

function FilterLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className={`rounded-full px-3 py-1 ${active ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>
      {children}
    </Link>
  );
}

/** Development only: made-up cancel-page answers. */
function sampleCancellations(summary: AccountSummary): CancellationResponse[] {
  const day = 86_400_000;
  const comments = ["Only surf Malibu and there's no forecast there yet.", null, "Money's tight this winter.", null, "Not surfing much until spring."];
  return summary.accounts.slice(0, 5).map((a, i) => ({
    id: i + 1, clerkUserId: a.id, noForecastAtBeach: i % 2 === 0, tooExpensive: i % 3 === 1,
    comment: comments[i], createdAt: summary.generatedAt - i * 3 * day,
  }));
}

/** Development only: a made-up year of growth for the MRR chart. */
function sampleMrr(now: number): MrrMonth[] {
  const day = 86_400_000;
  const bills = Array.from({ length: 40 }, (_, i) => {
    const start = now - (300 - i * 7) * day;
    const yearly = i % 3 === 0;
    const end = i % 9 === 4 ? start + (yearly ? 365 : 90) * day : now + 200 * day;
    const out = [];
    for (let s = start; s < end && s < now + 40 * day; s += (yearly ? 365 : 30.44) * day) {
      out.push({ subscriptionId: `s${i}`, amountCents: yearly ? 5000 : 500, periodStart: s, periodEnd: s + (yearly ? 365 : 30.44) * day });
    }
    return out;
  }).flat();
  return mrrHistory(bills, now);
}

/** Development only (?preview=sample): made-up accounts to check the layout without signing in. */
function sampleSummary(): AccountSummary {
  const now = Date.now();
  const day = 86_400_000;
  const users = Array.from({ length: 46 }, (_, i) => ({
    id: `user_${i}`,
    email: `reader${i}@example.com`,
    name: i % 3 ? null : `Sample Reader ${i}`,
    createdAt: now - Math.floor((i * 0.6 + (i % 4)) * day),
    lastActiveAt: now - (i % 5) * day,
    signupSource: i > 30 ? null : (["e01", "f01", "e01", "none", "instagram"] as const)[i % 5],
  }));
  const iso = (ms: number) => new Date(ms).toISOString();
  const rows = users.filter((_, i) => i % 4 === 0 || i % 7 === 0).map((u, i) => ({
    clerk_user_id: u.id,
    stripe_subscription_id: `sub_${i}`,
    status: i % 5 === 0 ? "canceled" : i % 3 === 0 ? "trialing" : "active",
    plan: i % 2 ? "monthly" : "yearly",
    price_cents: i % 2 ? 500 : 5000,
    current_period_end: iso(i % 5 === 0 ? now - day : now + 10 * day),
    promo_access_ends_at: null,
    created_at: iso(u.createdAt + 3_600_000),
    updated_at: iso(u.createdAt + 3_600_000),
  }));
  const discounts = new Map([
    ["sub_2", { percentOff: null, amountOffCents: null, endsAt: null, code: "FREEYEAR", lastInvoiceCents: 0 }],
    ["sub_4", { percentOff: 20, amountOffCents: null, endsAt: now + 200 * day, code: "SURF20", lastInvoiceCents: 4000 }],
    ["sub_1", { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: 500, codesUsed: ["ELNINO"], canceledAt: now - 2 * day, accessEndsAt: now + 12 * day }],
    ["sub_3", { percentOff: 100, amountOffCents: null, endsAt: now + 20 * day, code: "ELNINO", lastInvoiceCents: 0, codesUsed: ["ELNINO"] }],
    ["sub_5", { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: null, codesUsed: ["ELNINO"] }],
  ]);
  return summarizeAccounts(users, rows, now, 30, discounts);
}
