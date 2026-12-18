// A beach page's address: /california/beach/<slug> (lib/beachSlug.ts).
//
// Run: node scripts/test-beach-slugs.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const m = { exports: {} };
const js = ts.transpileModule(readFileSync('lib/beachSlug.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(`(function(module,exports){${js}\n})`, { Map })(m, m.exports);
const { slugify, beachSlugs, beachForSlug, beachPath } = m.exports;

const roster = [
  { code: 'DHS114', name: 'Hermosa Beach - 26th St' },
  { code: 'SMB-3-5', name: 'Venice City Beach' },
  { code: 'SMB-3-6', name: 'Venice City Beach' },
  { code: 'DPH 002B', name: 'Malibu - Surfrider Beach' },
  { code: 'X1', name: 'Playa Señora & Co.' },
];

assert.equal(slugify('Hermosa Beach - 26th St'), 'hermosa-beach-26th-st');
assert.equal(slugify('Playa Señora & Co.'), 'playa-senora-and-co');
const slugs = beachSlugs(roster);
assert.equal(slugs.get('DHS114'), 'hermosa-beach-26th-st');
assert.equal(slugs.get('SMB-3-5'), 'venice-city-beach-smb-3-5', 'shared names get the station code');
assert.equal(slugs.get('SMB-3-6'), 'venice-city-beach-smb-3-6');
assert.equal(new Set(slugs.values()).size, roster.length, 'every beach has its own slug');
for (const b of roster) assert.equal(beachForSlug(roster, slugs.get(b.code))?.code, b.code, b.code);
assert.equal(beachForSlug(roster, 'dph-002b')?.code, 'DPH 002B', 'the station code works too');
assert.equal(beachForSlug(roster, 'Hermosa-Beach-26th-St')?.code, 'DHS114', 'case does not matter');
assert.equal(beachForSlug(roster, 'venice-city-beach'), undefined, 'an ambiguous name opens nothing');
assert.equal(beachForSlug(roster, ''), undefined);
assert.equal(beachPath(roster, 'DHS114'), '/california/beach/hermosa-beach-26th-st');
assert.equal(beachPath(roster, 'nope'), null);
console.log('ok - beach page slugs');

// --- the daily beach limit for visitors without an account (useSignedOutBeachLimit.ts) ---
{
  const store = new Map();
  let now = new Date('2026-12-18T20:00:00Z'); // Dec 18, Pacific
  class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [now])); } }
  const window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } };
  const mod = { exports: {} };
  const src = ts.transpileModule(readFileSync('components/sandbox/useSignedOutBeachLimit.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const react = { useCallback: (f) => f, useMemo: (f) => f() };
  vm.runInNewContext(`(function(require,module,exports){${src}\n})`, { window, Intl, JSON, Array, Date: FakeDate })((n) => { if (n === 'react') return react; throw Error(n); }, mod, mod.exports);
  const { useSignedOutBeachLimit: makeLimit, SIGNED_OUT_BEACH_LIMIT } = mod.exports;
  assert.equal(SIGNED_OUT_BEACH_LIMIT, 3);
  const limit = makeLimit();
  limit.record('SHARED');
  assert.equal(limit.count(), 1, 'a shared link counts as one seen');
  assert.equal(limit.allow('A'), true);
  assert.equal(limit.allow('B'), true);
  assert.equal(limit.allow('C'), false, 'a fourth different beach asks for an account');
  assert.equal(limit.allow('A'), true, 'a beach already seen today stays open');
  assert.equal(limit.allow('SHARED'), true);
  limit.record('D');
  assert.equal(limit.count(), 4, 'a shared link opens even past the limit');
  now = new Date('2026-12-19T09:00:00Z'); // 1am Dec 19, Pacific: a new day
  assert.equal(limit.allow('C'), true, 'the count starts again the next Pacific day');
  assert.equal(limit.count(), 1);
  store.set('neptune_signed_out_beaches', '{not json');
  assert.equal(limit.allow('E'), true, 'unreadable storage starts fresh');
  console.log('ok - signed-out daily beach limit');
}
