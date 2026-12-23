// signup_source: the utm_source on the first link that brought this browser to
// Neptune (?utm_source=e01, f01, …), saved once and never overwritten, then
// copied to the Clerk account when one is made.
//
// Kept in two places in the browser, each restoring the other:
//   - a first-party cookie, so the server can read it when the account is
//     made, and so it is shared by projectneptune.co and its subdomains;
//   - localStorage, in case the cookie is cleared or set on another host.
// proxy.ts sets the cookie on the very first request, before any redirect can
// drop the query string; instrumentation-client.ts mirrors it on every page.
//
// Survives the email gate and sign-up (same browser, same cookie), and Stripe
// checkout too: startPurchase copies it into the checkout's metadata, so an
// activation link opened in another browser still carries it.

export const SIGNUP_SOURCE_COOKIE = "neptune_signup_source";
export const SIGNUP_SOURCE_STORAGE = "neptune_signup_source";
/** What an account made with no utm_source on record is saved as. */
export const NO_SIGNUP_SOURCE = "none";
/** One year: a reader who scans a sign today and signs up next summer still counts. */
export const SIGNUP_SOURCE_MAX_AGE = 60 * 60 * 24 * 365;
/** How long after an account is made its source may still be saved. Older accounts predate the tracking. */
export const SIGNUP_SOURCE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Lowercase, trimmed, and only [a-z0-9._-], at most 64 characters; null for anything else. */
export function cleanSignupSource(raw: string | null | undefined): string | null {
  const value = raw?.trim().toLowerCase();
  return value && /^[a-z0-9._-]{1,64}$/.test(value) ? value : null;
}

/** The parent domain for the cookie on projectneptune.co hosts; none elsewhere (localhost, previews). */
export function signupSourceCookieDomain(hostname: string): string | undefined {
  return /(^|\.)projectneptune\.co$/i.test(hostname) ? "projectneptune.co" : undefined;
}

function readCookie(): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${SIGNUP_SOURCE_COOKIE}=([^;]*)`));
  return cleanSignupSource(match ? decodeURIComponent(match[1]) : null);
}

function writeCookie(value: string) {
  const domain = signupSourceCookieDomain(window.location.hostname);
  document.cookie = `${SIGNUP_SOURCE_COOKIE}=${encodeURIComponent(value)}; Max-Age=${SIGNUP_SOURCE_MAX_AGE}; Path=/; SameSite=Lax`
    + (domain ? `; Domain=${domain}` : "") + (window.location.protocol === "https:" ? "; Secure" : "");
}

function readStorage(): string | null {
  try { return cleanSignupSource(window.localStorage.getItem(SIGNUP_SOURCE_STORAGE)); } catch { return null; }
}

/**
 * Browser only. Saves this visit's utm_source if nothing is saved yet, keeps
 * the cookie and localStorage in step, and returns the saved first touch.
 */
export function rememberSignupSource(): string | null {
  const saved = readCookie() ?? readStorage() ?? cleanSignupSource(new URLSearchParams(window.location.search).get("utm_source"));
  if (!saved) return null;
  if (readCookie() !== saved) writeCookie(saved);
  if (readStorage() !== saved) {
    try { window.localStorage.setItem(SIGNUP_SOURCE_STORAGE, saved); } catch { /* Private mode: the cookie still has it. */ }
  }
  return saved;
}
