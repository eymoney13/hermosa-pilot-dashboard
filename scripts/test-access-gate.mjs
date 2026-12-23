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
    '/california/privacy', '/california/terms', '/california/request-beach', '/california/beach/hermosa-beach-26th-st', '/faq', '/sign-in', '/sign-up',
    '/pro/start', '/pro/activate', '/pro/manage', '/unsubscribe/abc', '/api/pro/webhook', '/api/map-location',
    '/api/alerts/send', '/api/beach-requests']) assert.equal(isGatedPath(path), false, path);
  console.log('ok - only the forecast app is gated; info pages, auth, Pro and API routes stay public');
}

// --- proxy.ts ---
const runProxy = async (env, { userId, path, cookies = {} }) => {
  let handler = null;
  const next = () => 'next';
  const proxy = load('proxy.ts', {
    '@clerk/nextjs/server': { clerkMiddleware: (h) => { handler = h; return async (request) => (await h(async () => ({ userId }), request)) ?? 'next'; } },
    'next/server': { NextResponse: { next, redirect: (url) => ({ redirect: url.toString(), headers: new Headers() }) } },
    '@/lib/clerkConfig': clerkConfig(env),
    '@/lib/accessGate': gateFor(env),
    '@/lib/signupSource': load('lib/signupSource.ts', {}, env),
  }, env).default;
  const url = new URL(`https://dashboard.example${path}`);
  const request = { url: url.toString(), headers: new Headers(), cookies: { get: (name) => (name in cookies ? { value: cookies[name] } : undefined) },
    nextUrl: Object.assign(url, { clone: () => new URL(url) }) };
  const result = await proxy(request, {});
  return { result: result ?? 'next', handler };
};
{
  const on = { ...CLERK, NEPTUNE_ACCOUNT_REQUIRED: 'true' };
  let r = await runProxy(on, { userId: null, path: '/california?utm_source=qr&x=1' });
  assert.equal(r.result.redirect, 'https://dashboard.example/?utm_source=qr&x=1');
  // First touch for signup_source: set on the redirect itself, never over a saved one.
  assert.match(r.result.headers.get('set-cookie'), /^neptune_signup_source=qr; Max-Age=31536000; Path=\/; SameSite=Lax; Secure$/);
  r = await runProxy(on, { userId: null, path: '/california?utm_source=f01', cookies: { neptune_signup_source: 'e01' } });
  assert.equal(r.result.headers.get('set-cookie'), null, 'a saved first touch is not overwritten');
  r = await runProxy(on, { userId: 'user_1', path: '/california' });
  assert.equal(r.result, 'next');
  r = await runProxy(on, { userId: null, path: '/california/how-it-works' });
  assert.equal(r.result, 'next');
  r = await runProxy(CLERK, { userId: null, path: '/california' });
  assert.equal(r.result, 'next', 'flag off: anonymous readers still get the app');
  r = await runProxy(on, { userId: null, path: '/?utm_source=qr' });
  assert.equal(r.result, 'next', 'signed-out readers of / are let through, to the gated dashboard');
  console.log('ok - proxy sends signed-out readers of the app to / with their query string, and nothing else');
  console.log('ok - proxy saves the first utm_source as a cookie, even on a redirect, and never overwrites it');
}

// --- app/page.tsx ---
const home = async (env, { userId, query = {} } = {}) => {
  const page = load('app/page.tsx', {
    '@/components/CaliforniaDashboard': { __esModule: true, default: function CaliforniaDashboard() { return null; } },
    'next/navigation': { redirect: (url) => { throw Error(`redirect:${url}`); } },
    '@clerk/nextjs/server': { auth: async () => ({ userId }) },
    '@/lib/accessGate': gateFor(env),
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
  }, env).default;
  return page({ searchParams: Promise.resolve(query) });
};
{
  const on = { ...CLERK, NEPTUNE_ACCOUNT_REQUIRED: 'true' };
  await assert.rejects(home(CLERK, { userId: null, query: { utm_source: 'qr' } }), /redirect:\/california\?utm_source=qr/, 'flag off: / is the way into the app');
  await assert.rejects(home(on, { userId: 'user_1', query: { utm_source: 'qr' } }), /redirect:\/california\?utm_source=qr/, 'signed in: straight to the app');
  const r = await home(on, { userId: null, query: { utm_source: 'qr' } });
  assert.equal(r.type.name, 'CaliforniaDashboard', 'signed out: the dashboard, no landing page');
  assert.equal(r.props.gated, true, '... gated: a free account to open a beach');
  console.log('ok - / is the gated dashboard for signed-out readers, and the app for everyone else');
}
