// MRR history on /admin/accounts: built from paid Stripe bills.
//
// Run: node scripts/test-mrr-history.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const m = { exports: {} };
const js = ts.transpileModule(readFileSync('lib/mrrHistory.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
vm.runInNewContext(`(function(module,exports){${js}\n})`, { Intl, Date, Map, Set, Math })(m, m.exports);
const { mrrAt, mrrHistory } = m.exports;
const plain = (v) => JSON.parse(JSON.stringify(v));

const day = 86_400_000;
const d = (s) => Date.parse(s);
const monthly = (id, start, n, cents = 500) => Array.from({ length: n }, (_, i) => {
  const s = new Date(d(start)); s.setUTCMonth(s.getUTCMonth() + i);
  const e = new Date(s); e.setUTCMonth(e.getUTCMonth() + 1);
  return { subscriptionId: id, amountCents: cents, periodStart: s.getTime(), periodEnd: e.getTime() };
});
const yearly = (id, start, cents = 5000) => ({ subscriptionId: id, amountCents: cents, periodStart: d(start), periodEnd: d(start) + 365 * day });

// A yearly bill counts as a twelfth a month; $0 bills (trials, free promos) count nothing.
assert.equal(mrrAt([yearly('y', '2026-09-15T00:00:00Z')], d('2026-10-01T00:00:00Z')).get('y'), 417);
assert.equal(mrrAt([{ ...yearly('z', '2026-09-15T00:00:00Z'), amountCents: 0 }], d('2026-10-01T00:00:00Z')).size, 0);

const now = d('2026-12-10T20:00:00Z');
const bills = [
  ...monthly('a', '2026-09-20T00:00:00Z', 4),          // Sep→Dec, paying
  ...monthly('b', '2026-09-25T00:00:00Z', 2),          // Sep, Oct, then cancelled: lost in Nov
  yearly('c', '2026-11-05T00:00:00Z', 4000),           // new in Nov
  ...monthly('d', '2026-12-02T00:00:00Z', 1, 200),     // new this month
];
const h = plain(mrrHistory(bills, now));
assert.deepEqual(h.map((x) => x.key), ['2026-09', '2026-10', '2026-11', '2026-12'], 'empty months before the first sale are dropped');
const [sep, oct, nov, dec] = h;
assert.deepEqual([sep.mrrCents, sep.newCents, sep.lostCents, sep.retainedCents], [1000, 1000, 0, 0]);
assert.deepEqual([oct.mrrCents, oct.newCents, oct.lostCents, oct.retainedCents], [1000, 0, 0, 1000]);
assert.deepEqual([nov.mrrCents, nov.newCents, nov.lostCents, nov.retainedCents], [500 + 333, 333, 500, 500]);
assert.equal(dec.partial, true);
assert.deepEqual([dec.mrrCents, dec.newCents, dec.lostCents], [500 + 333 + 200, 200, 0]);
for (const x of h) assert.equal(x.retainedCents + x.newCents, x.mrrCents, `${x.key}: prior + new = MRR`);
assert.equal(h[0].label, 'Sep');

console.log('mrr history: ok');
