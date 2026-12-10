// Accounts required: which paths need sign-in, what the proxy does with a
// signed-out reader, and what / shows. Flag off must leave the site as it was.
//
// Run: node scripts/test-access-gate.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const load = (file, mocks, env) => {
  const m = { exports: {} };
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(`(function(require,module,exports,process){${js}\n})`, { URL, URLSearchParams, console, Promise })((name) => {
    if (name in mocks) return mocks[name];
    throw Error(`unexpected import ${name}`);
  }, m, m.exports, { env });
  return m.exports;
};

const CLERK = { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x', CLERK_SECRET_KEY: 'sk_test_x' };
const clerkConfig = (env) => ({ isClerkConfigured: () => Boolean(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && env.CLERK_SECRET_KEY) });
const gateFor = (env) => load('lib/accessGate.ts', { './clerkConfig': clerkConfig(env) }, env);

// --- lib/accessGate.ts ---
{
  const on = { ...CLERK, NEPTUNE_ACCOUNT_REQUIRED: 'true' };
  assert.equal(gateFor(on).accountRequired(on), true);
  assert.equal(gateFor(CLERK).accountRequired(CLERK), false, 'off unless the flag is "true"');
  const noClerk = { NEPTUNE_ACCOUNT_REQUIRED: 'true' };
  assert.equal(gateFor(noClerk).accountRequired(noClerk), false, 'never on without Clerk');

  const { isGatedPath } = gateFor(on);
  for (const path of ['/california', '/california/']) assert.equal(isGatedPath(path), true, path);
  for (const path of ['/', '/california/how-it-works', '/california/stories', '/california/news', '/california/team',
    '/california/privacy', '/california/terms', '/california/request-beach', '/faq', '/sign-in', '/sign-up',
    '/pro/start', '/pro/activate', '/pro/manage', '/unsubscribe/abc', '/api/pro/webhook', '/api/map-location',
    '/api/alerts/send', '/api/beach-requests']) assert.equal(isGatedPath(path), false, path);
  console.log('ok - only the forecast app is gated; info pages, auth, Pro and API routes stay public');
}

// --- proxy.ts ---
const runProxy = async (env, { userId, path }) => {
  let handler = null;
  const proxy = load('proxy.ts', {
    '@clerk/nextjs/server': { clerkMiddleware: (h) => { handler = h; return async (request) => h(async () => ({ userId }), request) ?? 'next'; } },
    'next/server': { NextResponse: { next: () => 'next', redirect: (url) => ({ redirect: url.toString() }) } },
    '@/lib/clerkConfig': clerkConfig(env),
    '@/lib/accessGate': gateFor(env),
  }, env).default;
  const url = new URL(`https://dashboard.example${path}`);
  const request = { url: url.toString(), nextUrl: Object.assign(url, { clone: () => new URL(url) }) };
  const result = await proxy(request, {});
  return { result: result ?? 'next', handler };
};
{
  const on = { ...CLERK, NEPTUNE_ACCOUNT_REQUIRED: 'true' };
  let r = await runProxy(on, { userId: null, path: '/california?utm_source=qr&x=1' });
  assert.deepEqual(r.result, { redirect: 'https://dashboard.example/?utm_source=qr&x=1' });
  r = await runProxy(on, { userId: 'user_1', path: '/california' });
  assert.equal(r.result, 'next');
  r = await runProxy(on, { userId: null, path: '/california/how-it-works' });
  assert.equal(r.result, 'next');
  r = await runProxy(CLERK, { userId: null, path: '/california' });
  assert.equal(r.result, 'next', 'flag off: anonymous readers still get the app');
  console.log('ok - proxy sends signed-out readers of the app to / with their query string, and nothing else');
}

// --- app/page.tsx ---
const home = async (env, { userId, query = {} }) => {
  const page = load('app/page.tsx', {
    'next/navigation': { redirect: (url) => { throw Error(`redirect:${url}`); } },
    '@clerk/nextjs/server': { auth: async () => ({ userId }) },
    '@/components/landing/LandingPage': { __esModule: true, default: function LandingPage() { return null; } },
    '@/lib/accessGate': gateFor(env),
    '@/lib/clerkConfig': clerkConfig(env),
    '@/lib/subscription': { isStripeConfigured: () => true },
    '@/lib/purchase': { isPaymentFirstEnabled: () => true },
    '@/lib/alerts': { isAlertsConfigured: () => false },
    '@/lib/features': { featuresFor: () => ({ beachAlerts: true }) },
    '@/lib/loadData': { loadDashboardData: async () => ({ beaches: [
      { code: 'A', predictionDate: '2026-12-09', forecast: [{ date: '2026-12-10', locked: false }] },
      { code: 'B', predictionDate: '2026-12-09', forecast: ['2026-12-10', '2026-12-11', '2026-12-12'].map((date) => ({ date, locked: false })) },
    ] }) },
    '@/lib/data': { getLocation: () => ({ listTopStations: ['A', 'B'] }), orderForList: (beaches) => beaches },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
  }, env).default;
  return page({ searchParams: Promise.resolve(query) });
};
{
  const on = { ...CLERK, NEPTUNE_ACCOUNT_REQUIRED: 'true' };
  await assert.rejects(home(CLERK, { userId: null, query: { utm_source: 'qr' } }), /redirect:\/california\?utm_source=qr/);
  await assert.rejects(home(on, { userId: 'user_1', query: { utm_source: 'qr' } }), /redirect:\/california\?utm_source=qr/);
  const landing = await home(on, { userId: null });
  assert.equal(landing.type.name, 'LandingPage');
  assert.equal(landing.props.checkoutReady, true);
  assert.equal(landing.props.alertsEnabled, false);
  assert.equal(landing.props.beach.code, 'B', 'the top beach with three forecast days');
  console.log('ok - / is the landing page for signed-out readers, and the app for everyone else');
}
