// /admin/accounts: who may open it, and how accounts are counted.
//
// Run: node scripts/test-admin-accounts.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const load = (file, mocks) => {
  const m = { exports: {} };
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(`(function(require,module,exports,process){${js}\n})`, { Intl, Date, Map, Set, Math, Array })((name) => {
    if (name in mocks) return mocks[name];
    throw Error(`unexpected import ${name}`);
  }, m, m.exports, { env: {} });
  return m.exports;
};

// The real entitlement rule, taken from lib/subscription.ts's own source.
const subSrc = readFileSync('lib/subscription.ts', 'utf8');
assert.match(subSrc, /export function entitlementFrom\(row: SubscriptionRow \| undefined, now = Date\.now\(\)\)/);
assert.match(subSrc, /rows\.some\(\(row\) => entitlementFrom\(row\)\)/, 'some() must not pass the index as `now`');
const LIVE = new Set(['active', 'trialing', 'past_due']);
const entitlementFrom = (row, now = Date.now()) => !!row && LIVE.has(row.status)
  && !(row.promo_access_ends_at && Date.parse(row.promo_access_ends_at) <= now)
  && !(row.current_period_end && Date.parse(row.current_period_end) <= now);

const plain = (v) => JSON.parse(JSON.stringify(v));
const s = load('lib/accountSummary.ts', { './subscription': { entitlementFrom } });

// Who may open it.
assert.deepEqual(plain(s.adminEmails({})), ['ethan@projectneptune.co', 'max@projectneptune.co']);
assert.equal(s.isAdmin(['Ethan@ProjectNeptune.co'], {}), true);
assert.equal(s.isAdmin(['max@projectneptune.co'], {}), true);
assert.equal(s.isAdmin(['someone@gmail.com'], {}), false);
assert.equal(s.isAdmin([], {}), false);
assert.equal(s.isAdmin(['ethan@projectneptune.co'], { NEPTUNE_ADMIN_EMAILS: 'ops@projectneptune.co' }), false, 'the setting replaces the default');
assert.equal(s.isAdmin(['ops@projectneptune.co'], { NEPTUNE_ADMIN_EMAILS: ' ops@projectneptune.co , x@y.co' }), true);

// How accounts are counted.
const now = Date.parse('2026-12-10T20:00:00Z');
const day = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
const user = (id, ageDays) => ({ id, email: `${id}@x.co`, name: null, createdAt: now - ageDays * day, lastActiveAt: null });
const row = (id, status, plan, extra = {}) => ({ clerk_user_id: id, status, plan, price_cents: plan === 'yearly' ? 5000 : 500,
  current_period_end: iso(now + 10 * day), promo_access_ends_at: null, created_at: iso(now - day), updated_at: iso(now - day), ...extra });

const users = [user('free1', 0), user('free2', 3), user('trial', 0), user('month', 5), user('year', 40),
  user('promo', 2), user('ended', 8), user('rejoined', 9), user('pastdue', 1)];
const rows = [
  row('trial', 'trialing', 'yearly'),
  row('month', 'active', 'monthly'),
  row('year', 'active', 'yearly'),
  row('promo', 'active', 'monthly', { promo_access_ends_at: iso(now + 20 * day) }),
  row('ended', 'canceled', 'monthly', { current_period_end: iso(now - day) }),
  row('rejoined', 'canceled', 'monthly', { updated_at: iso(now - 30 * day) }),
  row('rejoined', 'active', 'yearly', { updated_at: iso(now - 60 * day) }),
  row('pastdue', 'past_due', 'monthly'),
  row('user_from_other_clerk_instance', 'active', 'yearly'),
  { ...row(null, 'active', 'yearly') },
];
const out = s.summarizeAccounts(users, rows, now);
const tier = Object.fromEntries(out.accounts.map((a) => [a.id, a.tier]));
assert.deepEqual(plain(tier), { free1: 'free', free2: 'free', trial: 'trial', month: 'monthly', year: 'yearly', promo: 'promo', ended: 'ended', rejoined: 'yearly', pastdue: 'monthly' });
assert.equal(out.totals.all, 9, 'rows without a matching account are not counted');
assert.equal(out.totals.free, 2);
assert.equal(out.totals.paying, 4); // month, year, rejoined, pastdue
assert.equal(out.totals.pro, 6); // + trial + promo
assert.equal(out.mrrCents, 500 + 417 + 417 + 500);
assert.equal(out.accounts[0].createdAt >= out.accounts.at(-1).createdAt, true, 'newest first');

// Daily chart: 30 Pacific days ending today; current plan decides the colour.
assert.equal(out.daily.length, 30);
assert.equal(out.daily.at(-1).day, '2026-12-10');
assert.deepEqual(plain(out.daily.at(-1)), { day: '2026-12-10', free: 1, pro: 1 }); // free1, trial
assert.equal(out.daily.reduce((n, d) => n + d.free + d.pro, 0), 8, 'the 40-day-old account is outside the window');
assert.equal(s.dayKey(Date.parse('2026-12-10T07:30:00Z')), '2026-12-09', 'days are Pacific');

// Promo codes typed at Stripe checkout live only at Stripe.
const disc = new Map([
  ['sub_free', { percentOff: 100, amountOffCents: null, endsAt: now + 300 * day, code: 'FREEYEAR', lastInvoiceCents: 0 }],
  ['sub_half', { percentOff: 50, amountOffCents: null, endsAt: null, code: 'HALF', lastInvoiceCents: 2500 }],
  ['sub_amt', { percentOff: null, amountOffCents: 5000, endsAt: null, code: null, lastInvoiceCents: 0 }],
  ['sub_none', { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: 500 }],
  // A "once" coupon: gone from the subscription, only the $0 bill remains.
  ['sub_once', { percentOff: null, amountOffCents: null, endsAt: null, code: 'NEPTUNEPROYEAR1', lastInvoiceCents: 0 }],
  ['sub_trial', { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: 0 }],
  ['sub_oncepart', { percentOff: null, amountOffCents: null, endsAt: null, code: 'TENOFF', lastInvoiceCents: 4000 }],
]);
const withCodes = s.summarizeAccounts(
  [user('a', 1), user('b', 1), user('c', 1), user('d', 1), user('e', 1), user('f', 1), user('g', 1)],
  [row('a', 'active', 'yearly', { stripe_subscription_id: 'sub_free' }), row('b', 'active', 'yearly', { stripe_subscription_id: 'sub_half' }),
   row('c', 'active', 'yearly', { stripe_subscription_id: 'sub_amt' }), row('d', 'active', 'monthly', { stripe_subscription_id: 'sub_none' }),
   row('e', 'active', 'yearly', { stripe_subscription_id: 'sub_once' }), row('f', 'trialing', 'yearly', { stripe_subscription_id: 'sub_trial' }),
   row('g', 'active', 'yearly', { stripe_subscription_id: 'sub_oncepart' })],
  now, 30, disc);
const by = Object.fromEntries(withCodes.accounts.map((a) => [a.id, a]));
assert.equal(by.a.tier, 'promo', '100% off is free Pro, not a yearly subscriber');
assert.equal(by.a.promoCode, 'FREEYEAR');
assert.equal(by.a.discountEndsAt, now + 300 * day);
assert.equal(by.c.tier, 'promo', 'an amount off covering the price is free too');
assert.equal(by.b.tier, 'yearly');
assert.equal(by.b.effectivePriceCents, 2500);
assert.equal(by.d.effectivePriceCents, 500);
assert.equal(by.e.tier, 'promo', 'a free first year (once coupon) is free Pro even after Stripe drops the coupon');
assert.equal(by.e.promoCode, 'NEPTUNEPROYEAR1');
assert.equal(by.e.discountEndsAt, Date.parse(by.e.periodEnd), 'free until the paid-for year renews');
assert.equal(by.f.tier, 'trial', 'a $0 trial bill is a trial, not a promo');
assert.equal(by.g.tier, 'yearly');
assert.equal(by.g.effectivePriceCents, 4000, 'a partial once-off discount shows what the bill came to');
assert.equal(withCodes.totals.promo, 3);
assert.equal(withCodes.totals.paying, 3);
assert.equal(withCodes.mrrCents, Math.round(2500 / 12) + 500 + Math.round(4000 / 12), 'MRR counts what is actually charged');

// Codes stay on the account after the free period: ELNINO users who now pay, or left.
const hist = new Map([
  ['s1', { percentOff: 100, amountOffCents: null, endsAt: now + 20 * day, code: 'ELNINO', lastInvoiceCents: 0, codesUsed: ['ELNINO'] }],
  ['s2', { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: 500, codesUsed: ['ELNINO'] }],
  ['s3', { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: null, codesUsed: ['ELNINO'] }],
  ['s4', { percentOff: null, amountOffCents: null, endsAt: null, code: 'NEPTUNEPROYEAR1', lastInvoiceCents: 0, codesUsed: ['NEPTUNEPROYEAR1'] }],
]);
const h = s.summarizeAccounts(
  [user('p1', 1), user('p2', 1), user('p3', 1), user('p4', 1), user('p5', 1)],
  [row('p1', 'active', 'monthly', { stripe_subscription_id: 's1' }),
   row('p2', 'active', 'monthly', { stripe_subscription_id: 's2' }),
   row('p3', 'canceled', 'monthly', { stripe_subscription_id: 's3', current_period_end: iso(now - day) }),
   row('p4', 'active', 'yearly', { stripe_subscription_id: 's4' })],
  now, 30, hist);
const hb = Object.fromEntries(h.accounts.map((a) => [a.id, a]));
assert.deepEqual(plain(hb.p2.codesUsed), ['ELNINO'], 'still flagged after the free month, now paying');
assert.equal(hb.p2.tier, 'monthly');
assert.deepEqual(plain(hb.p3.codesUsed), ['ELNINO']);
assert.deepEqual(plain(hb.p5.codesUsed), []);
assert.deepEqual(plain(h.codes), [
  { code: 'ELNINO', accounts: 3, free: 1, paying: 1, left: 1 },
  { code: 'NEPTUNEPROYEAR1', accounts: 1, free: 1, paying: 0, left: 0 },
]);

// Cancelled in the billing portal: still Pro until the period ends, but flagged.
const cx = s.summarizeAccounts(
  [user('c1', 1), user('c2', 1)],
  [row('c1', 'trialing', 'yearly', { stripe_subscription_id: 'cs1' }), row('c2', 'active', 'monthly', { stripe_subscription_id: 'cs2' })],
  now, 30, new Map([['cs1', { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: 0, canceledAt: now - day, accessEndsAt: now + 13 * day }]]));
const cb = Object.fromEntries(cx.accounts.map((a) => [a.id, a]));
assert.equal(cb.c1.tier, 'trial', 'still a trial until it ends');
assert.equal(cb.c1.canceledAt, now - day);
assert.equal(cb.c1.accessEndsAt, now + 13 * day);
assert.equal(cb.c2.canceledAt, null);
assert.equal(cx.totals.cancelling, 1);

console.log('admin accounts: ok');
