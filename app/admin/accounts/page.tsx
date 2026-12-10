import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { loadAccountSummary } from "@/lib/adminAccounts";
import { ACCOUNT_TIERS, isAdmin, summarizeAccounts, type Account, type AccountSummary, type AccountTier } from "@/lib/accountSummary";
import { formatDollars } from "@/lib/proPlans";
import { montserrat } from "@/lib/fonts/montserrat";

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
const fmtTime = (v: number | null) => (v == null ? "—" : timeFmt.format(new Date(v)));

export default async function AdminAccountsPage({ searchParams }: {
  searchParams: Promise<{ show?: string; q?: string; preview?: string }>;
}) {
  const query = await searchParams;
  let summary: AccountSummary;
  let discountsKnown = true;
  if (process.env.NODE_ENV === "development" && query.preview === "sample") {
    summary = sampleSummary();
  } else {
    if (!isClerkConfigured()) notFound();
    const user = await currentUser();
    if (!user) redirect("/sign-in?next=/admin/accounts");
    const verified = user.emailAddresses.filter((e) => e.verification?.status === "verified").map((e) => e.emailAddress);
    if (!isAdmin(verified)) notFound();
    ({ summary, discountsKnown } = await loadAccountSummary());
  }

  const show = ACCOUNT_TIERS.includes(query.show as AccountTier) ? (query.show as AccountTier) : null;
  const q = query.q?.trim().toLowerCase() ?? "";
  const rows = summary.accounts.filter((a) =>
    (!show || a.tier === show) && (!q || a.email?.toLowerCase().includes(q) || a.name?.toLowerCase().includes(q)));
  const { totals } = summary;
  const href = (next: AccountTier | null) => {
    const p = new URLSearchParams();
    if (next) p.set("show", next);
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
          <Stat label="Pro (incl. trials)" value={totals.pro} note={`${totals.trial} on trial${totals.promo ? ` · ${totals.promo} promo` : ""}`} accent />
          <Stat label="Paying" value={totals.paying} note={`${totals.monthly} monthly · ${totals.yearly} yearly`} accent />
        </section>
        <p className="mt-3 text-sm text-gray-600">
          Monthly recurring revenue: <strong>{formatDollars(summary.mrrCents)}</strong>
          <span className="text-gray-500"> (paying subscribers after promo discounts, yearly counted as a twelfth; trials and free promos not included)</span>
        </p>
        {!discountsKnown && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Couldn&apos;t reach Stripe, so promo codes aren&apos;t shown: someone on a free promo code may be listed as Pro yearly or monthly. Reload to try again.
          </p>
        )}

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
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4">
            <nav className="flex flex-wrap gap-1.5 text-xs font-semibold">
              <FilterLink href={href(null)} active={!show}>All {totals.all}</FilterLink>
              {ACCOUNT_TIERS.filter((t) => t !== "promo" || totals.promo > 0).map((t) => (
                <FilterLink key={t} href={href(t)} active={show === t}>{TIER_LABEL[t]} {totals[t]}</FilterLink>
              ))}
            </nav>
            <form className="flex gap-2" action="/admin/accounts">
              {show && <input type="hidden" name="show" value={show} />}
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
                      {a.status === "past_due" && <span className="ml-1 text-xs font-semibold text-red-600">payment failing</span>}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(a.createdAt)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{fmtDate(a.lastActiveAt)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{fmtDate(a.proSince)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">
                      {a.tier === "free" ? "—"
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
    ["sub_2", { percentOff: 100, amountOffCents: null, endsAt: null, code: "FREEYEAR" }],
    ["sub_4", { percentOff: 20, amountOffCents: null, endsAt: now + 200 * day, code: "SURF20" }],
  ]);
  return summarizeAccounts(users, rows, now, 30, discounts);
}
