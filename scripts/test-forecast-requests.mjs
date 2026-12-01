// "Request a forecast at this beach": the API route against an in-memory
// Postgres (PGlite) loaded with scripts/forecast-requests-schema.sql.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(fs.readFileSync('scripts/forecast-requests-schema.sql', 'utf8'));
const cache = new Map();
function load(relative) {
  const file = path.resolve(relative);
  if (cache.has(file)) return cache.get(file).exports;
  const loadedModule = { exports: {} };
  cache.set(file, loadedModule);
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const native = createRequire(file);
  const require = (name) => name === '@neondatabase/serverless'
    ? { neon: () => Object.assign(
        async (strings, ...values) => (await db.query(strings.reduce((sql, part, i) => sql + (i ? '$' + i : '') + part, ''), values)).rows,
        { query: async (text, params) => (await db.query(text, params)).rows },
      ) }
    : name === 'server-only' ? {}
    : name.startsWith('@/') ? load(name.slice(2) + '.ts')
    : name.startsWith('.') ? load(path.join(path.dirname(relative), name) + '.ts')
    : native(name);
  new Function('require', 'module', 'exports', compiled)(require, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

const saved = { url: process.env.DATABASE_URL, flag: process.env.NEPTUNE_OUTLOOKS_ENABLED };
process.env.DATABASE_URL = 'test';
process.env.NEPTUNE_OUTLOOKS_ENABLED = 'true';
let n = 0;
const check = async (name, fn) => { await fn(); console.log(`ok ${++n} - ${name}`); };
try {
  const { POST } = load('app/api/forecast-requests/route.ts');
  const send = (data, origin = 'http://localhost:3000') => POST(new Request('http://localhost:3000/api/forecast-requests', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(data),
  }));
  const rows = async () => (await db.query('SELECT email, station_code, site_id FROM forecast_requests ORDER BY id')).rows;
  // MDRH-1 is an outlook station in data/outlooks/station_registry.csv; DHS104 is a forecast station.
  const req = { email: ' Swimmer@Example.com ', stationCode: 'MDRH-1' };

  await check('rejects other origins, bad email, unknown and forecast stations', async () => {
    assert.equal((await send(req, 'https://elsewhere.example')).status, 403);
    assert.equal((await send({ ...req, email: 'nope' })).status, 400);
    assert.equal((await send({ ...req, stationCode: 'NOT-A-STATION' })).status, 400);
    assert.equal((await send({ ...req, stationCode: 'DHS104' })).status, 400);
    assert.equal((await send({ ...req, website: 'spam' })).status, 200);
    assert.equal((await rows()).length, 0);
  });
  await check('stores one request per email per station, with its beach site', async () => {
    const first = await send(req);
    assert.equal(first.status, 200);
    assert.equal((await first.json()).alreadyRequested, false);
    const again = await send(req);
    assert.equal((await again.json()).alreadyRequested, true);
    const stored = await rows();
    assert.equal(stored.length, 1);
    assert.equal(stored[0].email, 'swimmer@example.com');
    assert.equal(stored[0].station_code, 'MDRH-1');
    assert.equal(stored[0].site_id, 'los-angeles--marina-del-rey-mothers-beach');
  });
  await check('counts per beach come straight from the table', async () => {
    await send({ email: 'other@example.com', stationCode: 'MDRH-1' });
    const { rows: counts } = await db.query('SELECT station_code, count(*)::int AS n FROM forecast_requests GROUP BY station_code');
    assert.deepEqual(counts, [{ station_code: 'MDRH-1', n: 2 }]);
  });
  await check('flag off: the endpoint does not exist; no database: 503', async () => {
    process.env.NEPTUNE_OUTLOOKS_ENABLED = '';
    assert.equal((await send(req)).status, 404);
    process.env.NEPTUNE_OUTLOOKS_ENABLED = 'true';
    delete process.env.DATABASE_URL;
    assert.equal((await send({ ...req, email: 'new@example.com' })).status, 503);
  });
  await check('creates the table on a database branch that lacks it, then saves', async () => {
    process.env.DATABASE_URL = 'test';
    await db.exec('DROP TABLE forecast_requests');
    const res = await send({ email: 'branch@example.com', stationCode: 'MDRH-1' });
    assert.equal(res.status, 200);
    assert.equal((await rows()).length, 1);
  });
  await check('the API schema matches scripts/forecast-requests-schema.sql', () => {
    const norm = (t) => t.replace(/--[^\n]*\n/g, '').replace(/\s+/g, ' ').trim();
    const fileStatements = fs.readFileSync('scripts/forecast-requests-schema.sql', 'utf8').split(';').map(norm).filter(Boolean);
    const { FORECAST_REQUESTS_SCHEMA } = load('lib/forecastRequestSchema.ts');
    assert.deepEqual(FORECAST_REQUESTS_SCHEMA.map(norm), fileStatements);
  });
  console.log(`${n} forecast request checks passed.`);
} finally {
  if (saved.url === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved.url;
  if (saved.flag === undefined) delete process.env.NEPTUNE_OUTLOOKS_ENABLED; else process.env.NEPTUNE_OUTLOOKS_ENABLED = saved.flag;
  await db.close();
}
