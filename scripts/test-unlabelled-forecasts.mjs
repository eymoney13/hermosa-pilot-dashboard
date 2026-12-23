// Forecasts released with NO reliability label (registry `reliability` empty):
// parsed as reliability null, put on the /california roster, grouped by their
// registry county, and rendered exactly like a labelled forecast. Unknown
// labels are still refused.
//
// Uses a temp copy of the committed outlook fixture and of today's published
// public/data/southbay files, with two of the 89 held stations added: DHS102B
// (joins Will Rogers State Beach, Los Angeles) and "Sharp Park Beach #3" (San Mateo,
// outside LA/Orange, and a code with spaces and "#").
import assert from 'node:assert/strict';
import {cpSync, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import ts from 'typescript';

const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const Papa = require('papaparse');
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');

let n = 0;
async function check(label, fn) { await fn(); console.log(`ok ${++n} - ${label}`); }
const plain = (v) => JSON.parse(JSON.stringify(v));

// ── A small TS/TSX module loader: "@/" paths, CSS modules, stubs ───────────
const mapProps = [];
const STUBS = {
  'server-only': {},
  'posthog-js': {__esModule: true, default: {capture() {}}},
  '@clerk/nextjs': {UserButton: () => null},
  // next/font/local only works inside the Next build; a font object is enough here.
  'next/font/local': {__esModule: true, default: () => ({className: 'font', variable: 'font-var', style: {}})},
  'next/link': {__esModule: true, default: ({href, children, ...p}) => React.createElement('a', {href, ...p}, children)},
  // Leaflet can't render on the server; record what the map was given instead.
  'components/OverviewMapClient.tsx': {__esModule: true, default: (p) => { mapProps.push(p); return null; }},
};
const cache = new Map();
function resolveFile(spec, fromDir) {
  const base = spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : path.resolve(fromDir, spec);
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext;
  }
  throw new Error(`cannot resolve ${spec} from ${fromDir}`);
}
function requireFrom(spec, fromDir) {
  if (spec in STUBS) return STUBS[spec];
  if (spec.endsWith('.css')) return new Proxy({}, {get: (_, k) => (k === '__esModule' ? undefined : String(k))});
  if (!spec.startsWith('.') && !spec.startsWith('@/')) return require(spec);
  const file = resolveFile(spec, fromDir);
  const rel = path.relative(ROOT, file);
  if (rel in STUBS) return STUBS[rel];
  return loadModule(file);
}
function loadModule(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const m = {exports: {}};
  cache.set(file, m);
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText;
  new Function('require', 'module', 'exports', js)((s) => requireFrom(s, path.dirname(file)), m, m.exports);
  return m.exports;
}
const load = (rel) => loadModule(path.join(ROOT, rel));

// ── Fixture: committed outlook data + today's southbay files + two of the 89 ─
const NOW = new Date('2026-11-25T12:00:00Z');
const csv = (file) => Papa.parse(readFileSync(file, 'utf8'), {header: true, skipEmptyLines: true});
const writeCsv = (file, {data, meta}) => writeFileSync(file, Papa.unparse(data, {columns: meta.fields}) + '\n');

function buildFixture({sharpParkReliability = '', extraRegistry = []} = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'unlabelled-'));
  cpSync(path.join(ROOT, 'scripts/fixtures/outlooks/data'), path.join(dir, 'data'), {recursive: true});
  cpSync(path.join(ROOT, 'public/data/southbay'), path.join(dir, 'public/data/southbay'), {recursive: true});

  const reg = path.join(dir, 'data/outlooks/station_registry.csv');
  const r = csv(reg);
  const row = (o) => Object.fromEntries(r.meta.fields.map((f) => [f, o[f] ?? '']));
  r.data.push(
    row({StationCode: 'DHS102B', StationName: 'DHS102B-Will Rogers State Beach, Los Angeles', Latitude: '34.0386', Longitude: '-118.544',
      county: 'Los Angeles', site_id: 'los-angeles--will-rogers-state-beach', site_name: 'Will Rogers State Beach', site_verified: 'false',
      classification: 'forecast', reliability: '', reliability_reason: ''}),
    row({StationCode: 'Sharp Park Beach #3', StationName: 'Sharp Park Beach #3-Sharp Park Beach, San Mateo', Latitude: '37.6299', Longitude: '-122.495',
      county: 'San Mateo', site_id: 'san-mateo--sharp-park-beach', site_name: 'Sharp Park Beach', site_verified: 'false',
      classification: 'forecast', reliability: sharpParkReliability, reliability_reason: ''}),
    ...extraRegistry.map(row),
  );
  writeCsv(reg, r);

  // Predictions for the two, cloned from a neighbour's row: what the southbay
  // publish would carry once their codes are in its BEACH_FILTER.
  const clones = [['DHS103', 'DHS102B', 34.0386, -118.544], ['Francis State Beach', 'Sharp Park Beach #3', 37.6299, -122.495]];
  for (const f of ['nowcast_latest.csv', 'forecast_3day.csv', 'history_3day.csv']) {
    const file = path.join(dir, 'public/data/southbay', f);
    const t = csv(file);
    for (const [from, to, lat, lon] of clones) {
      const src = t.data.find((x) => x.StationCode === from);
      assert.ok(src, `${f}: no ${from} row to clone`);
      const copy = {...src, StationCode: to};
      if ('StationName' in copy) copy.StationName = to;
      if ('Latitude' in copy) { copy.Latitude = String(lat); copy.Longitude = String(lon); }
      t.data.push(copy);
    }
    writeCsv(file, t);
  }
  return dir;
}

const ON = {NEPTUNE_OUTLOOKS_ENABLED: 'true'};
const parse = load('lib/outlooks/parse.ts');
const loader = load('lib/outlooks/load.ts');
const board = load('lib/outlooks/board.ts');
const {LOCATIONS} = load('lib/data.ts');
const loadData = load('lib/loadData.ts');
const fixture = buildFixture({extraRegistry: [
  // A typo'd label and an unknown one: never shown, never treated as "no label".
  {StationCode: 'SE-040', StationName: 'SE-040-Cardiff State Beach, San Diego', Latitude: '33.0127', Longitude: '-117.281', county: 'San Diego',
    site_id: 'san-diego--cardiff-state-beach', site_name: 'Cardiff State Beach', site_verified: 'false', classification: 'forecast', reliability: 'Strong'},
  {StationCode: 'SE-050', StationName: 'SE-050', Latitude: '33.0', Longitude: '-117.28', county: 'San Diego',
    site_id: 'san-diego--cardiff-state-beach', site_name: 'Cardiff State Beach', site_verified: 'false', classification: 'forecast', reliability: 'beta'},
]});
const errors = [];
const realError = console.error;
console.error = (...a) => errors.push(a.join(' '));
const net = await loader.loadOutlookNetwork({forecastBeaches: [], displayNames: LOCATIONS.california.beachNames, env: ON, now: NOW, root: fixture});
console.error = realError;
const forecasts = net.sites.flatMap((s) => s.stations).filter((s) => s.kind === 'forecast');
const byCode = (c) => forecasts.find((s) => s.station.code === c);

// ── Parsing ────────────────────────────────────────────────────────────────
await check('parseReliability: "" is no label, known labels pass, anything else is refused', () => {
  assert.equal(parse.parseReliability(''), null);
  assert.equal(parse.parseReliability('  '), null);
  assert.equal(parse.parseReliability(undefined), null);
  for (const l of ['strong', 'fair', 'grandfathered']) assert.equal(parse.parseReliability(l), l);
  for (const l of ['Strong', 'beta', 'none', 'null', 'grandfather']) assert.equal(parse.parseReliability(l), undefined, l);
});
await check('a forecast with reliability "" is kept, as a forecast with no label or reason', () => {
  for (const code of ['DHS102B', 'Sharp Park Beach #3']) {
    const s = byCode(code);
    assert.ok(s, code);
    assert.equal(s.kind, 'forecast');
    assert.equal(s.reliability, null);
    assert.equal(s.reliabilityReason, null);
  }
});
await check('an unknown label is still dropped, and logged', () => {
  assert.equal(byCode('SE-040'), undefined);
  assert.equal(byCode('SE-050'), undefined);
  assert.ok(errors.some((e) => e.includes('SE-040') && e.includes('"Strong"')), errors.join('\n'));
  assert.ok(errors.some((e) => e.includes('SE-050') && e.includes('"beta"')));
  assert.equal(net.sites.some((s) => s.id === 'san-diego--cardiff-state-beach'), false);
});
await check('existing labelled forecasts are unchanged (3 strong, 3 fair, 13 grandfathered)', () => {
  const by = (r) => forecasts.filter((s) => s.reliability === r).map((s) => s.station.code).sort();
  assert.deepEqual(plain(by('strong')), ['DHS113', 'SMB-3-5', 'SMB-3-6']);
  assert.deepEqual(plain(by('fair')), ['0', 'DHS115', 'SMB-2-10']);
  assert.equal(by('grandfathered').length, 13);
  assert.deepEqual(plain(by(null)), ['DHS102B', 'Sharp Park Beach #3']);
  assert.equal(byCode('SMB-2-13').reliabilityReason, 'below_requirements');
});
await check('a site with two forecast stations (Will Rogers: DHS102B + DHS103) keeps both, forecasts first', () => {
  const mb = net.sites.find((s) => s.id === 'los-angeles--will-rogers-state-beach');
  const fc = mb.stations.filter((s) => s.kind === 'forecast').map((s) => s.station.code);
  assert.deepEqual(plain(fc.sort()), ['DHS102B', 'DHS103']);
  assert.equal(mb.stations[0].kind, 'forecast');
  assert.equal(mb.stations[1].kind, 'forecast');
  assert.equal(mb.hasForecast, true);
  assert.equal(mb.multiStation, true);
});
await check('registryForecasts lists exactly the forecast stations the network shows', () => {
  const reg = csv(path.join(fixture, 'data/outlooks/station_registry.csv')).data;
  const listed = parse.registryForecasts(reg, {}).map((f) => f.code).sort();
  assert.deepEqual(plain(listed), plain(forecasts.map((s) => s.station.code).sort()));
  const sp = parse.registryForecasts(reg, {}).find((f) => f.code === 'Sharp Park Beach #3');
  assert.deepEqual(plain(sp), {code: 'Sharp Park Beach #3', name: 'Sharp Park Beach', county: 'San Mateo', siteId: 'san-mateo--sharp-park-beach'});
});

await check('duplicates of a beach already on the board are hidden (DHS113B, DHS115B, DHS103B, DHS002)', () => {
  const reg = csv(path.join(ROOT, 'data/outlooks/station_registry.csv')).data;
  const listed = new Set(parse.registryForecasts(reg, {}).map((f) => f.code));
  for (const code of ['DHS113B', 'DHS115B', 'DHS103B', 'DHS002']) {
    assert.ok(reg.some((r) => r.StationCode === code), `${code} should still be in the published registry`);
    assert.equal(listed.has(code), false, code);
  }
  for (const code of ['DHS113', 'DHS115', 'DHS103', 'DPH 002B', 'DHS102B']) assert.ok(listed.has(code), code);
});

// ── The /california roster ─────────────────────────────────────────────────
process.chdir(fixture);
const saved = process.env.NEPTUNE_OUTLOOKS_ENABLED;
process.env.NEPTUNE_OUTLOOKS_ENABLED = 'true';
const on = await loadData.loadDashboardData(LOCATIONS.california);
const onCodes = await loadData.loadStationCodes(LOCATIONS.california);
const southbayOn = await loadData.loadDashboardData(LOCATIONS.southbay);
delete process.env.NEPTUNE_OUTLOOKS_ENABLED;
const off = await loadData.loadDashboardData(LOCATIONS.california);
if (saved === undefined) delete process.env.NEPTUNE_OUTLOOKS_ENABLED; else process.env.NEPTUNE_OUTLOOKS_ENABLED = saved;
process.chdir(ROOT);
const beach = (c) => on.beaches.find((b) => b.code === c);

await check('/california shows released no-label forecasts that have a nowcast row', () => {
  assert.ok(beach('DHS102B'));
  assert.ok(beach('Sharp Park Beach #3'));
  assert.equal(beach('Sharp Park Beach #3').latitude, 37.6299);
  assert.ok(beach('Sharp Park Beach #3').forecast.length > 0);
  assert.equal(beach('SE-040'), undefined);
  assert.equal(on.beaches.length, off.beaches.length + 2);
});
await check('alert sign-up validation accepts the new stations too', () => {
  assert.ok(onCodes.includes('DHS102B'));
  assert.ok(onCodes.includes('Sharp Park Beach #3'));
});
await check('flag off, or another board: the roster is exactly the hand-listed one', () => {
  assert.equal(off.beaches.some((b) => b.code === 'DHS102B' || b.code === 'Sharp Park Beach #3'), false);
  assert.equal(southbayOn.beaches.some((b) => b.code === 'DHS102B'), false);
});
await check('names are made unique only where they would collide; curated names untouched', () => {
  assert.equal(beach('Sharp Park Beach #3').name, 'Sharp Park Beach');
  assert.equal(beach('DHS113').name, 'Manhattan Beach - 28th st');
  assert.equal(new Set(on.beaches.map((b) => b.name)).size, on.beaches.length);
});

// ── Board layout helpers ───────────────────────────────────────────────────
const counties = board.registryCounties(net);
const FIXED = [['Los Angeles County', ['DHS113']], ['Orange County', ['0']], ['San Mateo County', ['Francis State Beach']]];
await check('county sections: hand-kept lists win, registry counties next, then "Other beaches"', () => {
  const ordered = [...on.beaches, {code: 'NO-COUNTY', latitude: 30}].sort((a, b) => b.latitude - a.latitude);
  const groups = board.groupByCounty(ordered, FIXED, counties);
  const find = (code) => groups.find((g) => g.beaches.some((b) => b.code === code))?.county;
  assert.equal(find('DHS113'), 'Los Angeles County');
  assert.equal(find('DHS102B'), 'Los Angeles County');
  assert.equal(find('Sharp Park Beach #3'), 'San Mateo County');
  assert.deepEqual(plain(groups.at(-1)), {county: 'Other beaches', beaches: [{code: 'NO-COUNTY', latitude: 30}]});
  // Fixed sections keep their order and come first.
  const names = groups.map((g) => g.county);
  assert.ok(names.indexOf('Los Angeles County') < names.indexOf('Orange County'));
});
await check('a beach keeps its Outlook row until one of its forecasts is actually drawn', () => {
  const malibu = {id: 'm', stations: [{kind: 'forecast', station: {code: 'DHS001'}}, {kind: 'outlook', station: {code: 'X'}}]};
  const n = {sites: [malibu]};
  assert.equal(board.outlookListSites(n, new Set()).length, 1);
  assert.equal(board.outlookListSites(n, new Set(['DHS001'])).length, 0);
  assert.deepEqual(board.outlookListSites(null, new Set()), []);
});

// ── Components ─────────────────────────────────────────────────────────────
const {default: SandboxDashboard} = load('components/sandbox/SandboxDashboard.tsx');
const render = (network, code) => {
  mapProps.length = 0;
  const html = renderToStaticMarkup(React.createElement(SandboxDashboard, {
    beaches: on.beaches, predictionDate: on.predictionDate, fallbackCenter: [33.9, -118.4], initialBeach: code,
    entitled: true, alertsEnabled: false, checkoutReady: false, account: null, faq: null,
    news: [], newsEnabled: false, advisory: {label: 'Advisory', href: '#'}, outlooks: network,
  }));
  return {html, map: [...mapProps]};
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

await check('the beach page renders a no-label forecast: name, risk, prediction note, no badge', () => {
  for (const code of ['Sharp Park Beach #3', 'DHS102B']) {
    const {html} = render(net, code);
    const t = text(html);
    assert.ok(t.includes(beach(code).name), code);
    assert.match(t, /risk/i);
    // The prediction note: the header's footer line (was "Neptune model prediction.").
    assert.match(t, /% chance of unsafe bacteria/);
    assert.match(t, /Advisories/);
    assert.doesNotMatch(t, /grandfather|reliab|strong forecast|fair forecast|Forecast coming soon/i, code);
  }
});
await check('a no-label forecast renders exactly as the same forecast with a label', async () => {
  const labelledFixture = buildFixture({sharpParkReliability: 'strong'});
  const labelled = await loader.loadOutlookNetwork({forecastBeaches: [], displayNames: LOCATIONS.california.beachNames, env: ON, now: NOW, root: labelledFixture});
  assert.equal(labelled.sites.flatMap((s) => s.stations).find((s) => s.station.code === 'Sharp Park Beach #3').reliability, 'strong');
  assert.equal(render(net, 'Sharp Park Beach #3').html, render(labelled, 'Sharp Park Beach #3').html);
});
await check('the map gets coloured forecast pins for both, and no outlook pin for them', () => {
  const {map} = render(net, 'DHS102B');
  // openForecast lands on the beach page, so render the map view too (the
  // homepage opens on search, with no map).
  const overview = renderToStaticMarkup(React.createElement(SandboxDashboard, {
    initialView: 'map', beaches: on.beaches, predictionDate: on.predictionDate, fallbackCenter: [33.9, -118.4], entitled: false,
    alertsEnabled: false, checkoutReady: false, account: null, faq: null, news: [], newsEnabled: false, advisory: {label: 'A', href: '#'}, outlooks: net,
  }));
  assert.equal(map.length, 0);   // the beach page has no map
  assert.ok(overview.length > 0);
  const p = mapProps.at(-1);
  const pinned = p.beaches.map((b) => b.code);
  assert.ok(pinned.includes('DHS102B') && pinned.includes('Sharp Park Beach #3'));
  const outlookPinIds = p.outlookPins.map((x) => x.id);
  assert.equal(outlookPinIds.includes('DHS102B') || outlookPinIds.includes('Sharp Park Beach #3'), false);
});
