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
  vm.runInNewContext(`(function(require,module,exports,process){${js}\n})`, { URL, URLSearchParams, console, Promise, Headers, crypto })((name) => {
    if (name in mocks) return mocks[name];
    throw Error(`unexpected import ${name}`);
  }, m, m.exports, { env });
  return m.exports;
};

const CLERK = { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_x', CLERK_SECRET_KEY: 'sk_test_x' };
const clerkConfig = (env) => ({ isClerkConfigured: () => Boolean(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && env.CLERK_SECRET_KEY) });
const gateFor = (env) => load('lib/accessGate.ts', { './clerkConfig': clerkConfig(env) }, env);
const PH_KEY = 'phc_test';
const experimentFor = (env, evaluate = async () => null) => ({ ...load('lib/landingExperiment.ts', {}, env), evaluateLandingVariant: evaluate });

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
const runProxy = async (env, { userId, path, cookies = {} }) => {
  let handler = null;
  const next = (init) => {
    if (!init) return 'next';
    const set = {};
    return { next: true, requestHeaders: init.request.headers, cookies: { set: (c) => { set[c.name] = c; } }, set };
  };
  const proxy = load('proxy.ts', {
    '@clerk/nextjs/server': { clerkMiddleware: (h) => { handler = h; return async (request) => (await h(async () => ({ userId }), request)) ?? 'next'; } },
    'next/server': { NextResponse: { next, redirect: (url) => ({ redirect: url.toString() }) } },
    '@/lib/clerkConfig': clerkConfig(env),
    '@/lib/accessGate': gateFor(env),
    '@/lib/landingExperiment': experimentFor(env),
  }, env).default;
  const url = new URL(`https://dashboard.example${path}`);
  const request = {
    url: url.toString(), headers: new Headers(), nextUrl: Object.assign(url, { clone: () => new URL(url) }),
    cookies: { has: (n) => n in cookies, get: (n) => (n in cookies ? { value: cookies[n] } : undefined) },
  };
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

  const env = { ...on, NEXT_PUBLIC_POSTHOG_KEY: PH_KEY };
  r = await runProxy(env, { userId: null, path: '/' });
  const minted = r.result.requestHeaders.get('x-neptune-distinct-id');
  assert.match(minted, /^[\w-]{8,64}$/, 'a first visit to / gets an id on the request');
  assert.equal(r.result.set.neptune_ph_id.value, minted, '... and the same id in a cookie for posthog-js');
  r = await runProxy(env, { userId: null, path: '/', cookies: { neptune_ph_id: 'abcdef12-3456' } });
  assert.equal(r.result.requestHeaders.get('x-neptune-distinct-id'), 'abcdef12-3456', 'a returning visitor keeps their id');
  assert.deepEqual(r.result.set, {}, '... and the cookie is not rewritten');
  r = await runProxy(env, { userId: null, path: '/', cookies: { [`ph_${PH_KEY}_posthog`]: '{}' } });
  assert.equal(r.result, 'next', 'nothing minted once posthog-js has its own cookie');
  r = await runProxy(env, { userId: 'user_1', path: '/' });
  assert.equal(r.result, 'next', 'nothing minted for a signed-in reader');
  console.log('ok - proxy gives a first-time signed-out visitor to / a PostHog distinct id, once');
}

// --- app/page.tsx ---
const Fragment = Symbol('Fragment');
const home = async (env, { userId, query = {}, cookies = {}, headers = {}, evaluate } = {}) => {
  const asked = [];
  const page = load('app/page.tsx', {
    'next/headers': {
      cookies: async () => ({ get: (n) => (n in cookies ? { value: cookies[n] } : undefined) }),
      headers: async () => new Headers(headers),
    },
    '@/components/CaliforniaDashboard': { __esModule: true, default: function CaliforniaDashboard() { return null; } },
    '@/components/LandingExposure': { __esModule: true, default: function LandingExposure() { return null; } },
    '@/lib/landingExperiment': experimentFor(env, async (id) => { asked.push(id); return evaluate ? evaluate(id) : null; }),
    'next/navigation': { redirect: (url) => { throw Error(`redirect:${url}`); } },
    '@clerk/nextjs/server': { auth: async () => ({ userId }) },
    '@/components/landing/LandingPage': { __esModule: true, default: function LandingPage() { return null; } },
    '@/lib/accessGate': gateFor(env),
    '@/lib/clerkConfig': clerkConfig(env),
    '@/lib/subscription': { isStripeConfigured: () => true },
    '@/lib/purchase': { isPaymentFirstEnabled: () => true },
    '@/lib/alerts': { isAlertsConfigured: () => false },
    '@/lib/features': { featuresFor: () => ({ beachAlerts: true }) },
    '@/lib/coverage': { californiaCoverage: async () => ({ forecast: 114, outlook: 100 }) },
    '@/lib/landingPreview': { LANDING_PREVIEW_BEACH: { code: 'DHS113', predictionDate: '2026-10-20' } },
    'react/jsx-runtime': { Fragment, jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
  }, env).default;
  const tree = await page({ searchParams: Promise.resolve(query) });
  // A fragment of [exposure?, page]: the page, and the variant recorded (if any).
  const children = tree.type === Fragment ? [tree.props.children].flat().filter(Boolean) : [tree];
  const exposure = children.find((c) => c.type.name === 'LandingExposure');
  return { ...children.find((c) => c.type.name !== 'LandingExposure'), exposed: exposure?.props.variant ?? null, asked };
};
{
  const on = { ...CLERK, NEPTUNE_ACCOUNT_REQUIRED: 'true' };
  await assert.rejects(home(CLERK, { userId: null, query: { utm_source: 'qr' } }), /redirect:\/california\?utm_source=qr/);
  await assert.rejects(home(on, { userId: 'user_1', query: { utm_source: 'qr' } }), /redirect:\/california\?utm_source=qr/);
  const landing = await home(on, { userId: null });
  assert.equal(landing.type.name, 'LandingPage');
  assert.equal(landing.props.checkoutReady, true);
  assert.equal(landing.props.alertsEnabled, false);
  assert.equal(landing.props.beach.predictionDate, '2026-10-20', 'the frozen Manhattan Beach sample, never live data');
  assert.equal(landing.exposed, null, 'no id, no assignment: the control, and no exposure recorded');
  console.log('ok - / is the landing page for signed-out readers, and the app for everyone else');

  const env = { ...on, NEXT_PUBLIC_POSTHOG_KEY: PH_KEY };
  const phCookie = { [`ph_${PH_KEY}_posthog`]: encodeURIComponent(JSON.stringify({ distinct_id: 'returning-1' })) };
  let r = await home(env, { userId: null, cookies: phCookie, evaluate: async () => 'test' });
  assert.equal(r.type.name, 'CaliforniaDashboard', 'test: the dashboard');
  assert.equal(r.props.gated, true, '... gated');
  assert.equal(r.exposed, 'test');
  assert.deepEqual(r.asked, ['returning-1'], "PostHog is asked about the id in the visitor's own PostHog cookie");
  r = await home(env, { userId: null, headers: { 'x-neptune-distinct-id': 'first-visit-1' }, evaluate: async () => 'control' });
  assert.equal(r.type.name, 'LandingPage', 'control: the landing page');
  assert.equal(r.exposed, 'control');
  assert.deepEqual(r.asked, ['first-visit-1'], 'a first visit uses the id the proxy minted');
  r = await home(env, { userId: null, headers: { 'x-neptune-distinct-id': 'first-visit-2' }, evaluate: async () => null });
  assert.equal(r.type.name, 'LandingPage', 'PostHog unreachable: the control');
  assert.equal(r.exposed, null, '... with no exposure, so an outage never skews the test');
  r = await home(env, { userId: null, query: { landing: 'test' }, cookies: phCookie, evaluate: async () => 'control' });
  assert.equal(r.type.name, 'CaliforniaDashboard', '?landing=test forces the test variant');
  assert.equal(r.exposed, null, '... records nothing');
  assert.deepEqual(r.asked, [], '... and does not ask PostHog');
  r = await home(env, { userId: null, query: { landing: 'control' }, cookies: phCookie, evaluate: async () => 'test' });
  assert.equal(r.type.name, 'LandingPage', '?landing=control forces the control');
  await assert.rejects(home(env, { userId: 'user_1', cookies: phCookie, evaluate: async () => 'test' }), /redirect:\/california/, 'signed in: never in the test');
  console.log('ok - signed-out visitors to / get the variant PostHog assigns, recorded once; ?landing= forces one for QA');
}
