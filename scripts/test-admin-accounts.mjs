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
  ['sub_free', { percentOff: 100, amountOffCents: null, endsAt: now + 300 * day, code: 'FREEYEAR' }],
  ['sub_half', { percentOff: 50, amountOffCents: null, endsAt: null, code: 'HALF' }],
  ['sub_amt', { percentOff: null, amountOffCents: 5000, endsAt: null, code: null }],
]);
const withCodes = s.summarizeAccounts(
  [user('a', 1), user('b', 1), user('c', 1), user('d', 1)],
  [row('a', 'active', 'yearly', { stripe_subscription_id: 'sub_free' }), row('b', 'active', 'yearly', { stripe_subscription_id: 'sub_half' }),
   row('c', 'active', 'yearly', { stripe_subscription_id: 'sub_amt' }), row('d', 'active', 'monthly', { stripe_subscription_id: 'sub_none' })],
  now, 30, disc);
const by = Object.fromEntries(withCodes.accounts.map((a) => [a.id, a]));
assert.equal(by.a.tier, 'promo', '100% off is free Pro, not a yearly subscriber');
assert.equal(by.a.promoCode, 'FREEYEAR');
assert.equal(by.a.discountEndsAt, now + 300 * day);
assert.equal(by.c.tier, 'promo', 'an amount off covering the price is free too');
assert.equal(by.b.tier, 'yearly');
assert.equal(by.b.effectivePriceCents, 2500);
assert.equal(by.d.effectivePriceCents, 500);
assert.equal(withCodes.totals.promo, 2);
assert.equal(withCodes.totals.paying, 2);
assert.equal(withCodes.mrrCents, Math.round(2500 / 12) + 500, 'MRR counts what is actually charged');

console.log('admin accounts: ok');
