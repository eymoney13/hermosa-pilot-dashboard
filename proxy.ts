import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { accountRequired, isGatedPath } from "@/lib/accessGate";
import { LANDING_ID_COOKIE, LANDING_ID_HEADER, posthogCookieName } from "@/lib/landingExperiment";

// proxy.ts, not middleware.ts: Next 16 renamed the convention and deprecates
// the old name. A single function, default-exported, is what the file must
// provide (see node_modules/next/dist/docs — proxy.md).
//
// clerkMiddleware() establishes the session so auth() can be read further in.
// With accounts required (lib/accessGate.ts, NEPTUNE_ACCOUNT_REQUIRED), a
// signed-out reader who opens the forecast app is sent to the landing page at
// /, which explains the free account and Pro and offers both. Not
// auth.protect(): that would drop them on a bare Clerk sign-in form with no
// explanation. The query string travels with them (UTM tags from QR codes).
// app/[location]/page.tsx checks again on the server.
//
// Accounts not required: nothing is gated, as before. Pass-through when Clerk
// is unconfigured, so the site is unchanged until the keys exist.
const clerkProxy = isClerkConfigured()
  ? clerkMiddleware(async (auth, request) => {
      if (!accountRequired()) return;
      if (request.nextUrl.pathname === "/") return (await auth()).userId ? undefined : landingIdentity(request);
      if (!isGatedPath(request.nextUrl.pathname)) return;
      if ((await auth()).userId) return;
      const landing = request.nextUrl.clone();
      landing.pathname = "/";
      return NextResponse.redirect(landing);
    })
  : null;

// The landing page A/B test (lib/landingExperiment.ts) needs a PostHog distinct
// id before posthog-js has ever run. A returning visitor already has one in
// their PostHog cookie, and the page reads it from there. A first visit gets
// one minted here: on the request, so the page can ask PostHog for the variant
// now, and in a cookie, so posthog-js starts with the same id.
function landingIdentity(request: NextRequest) {
  const phCookie = posthogCookieName();
  if (phCookie && request.cookies.has(phCookie)) return NextResponse.next();
  const existing = request.cookies.get(LANDING_ID_COOKIE)?.value;
  const id = existing && /^[\w-]{8,64}$/.test(existing) ? existing : crypto.randomUUID();
  const headers = new Headers(request.headers);
  headers.set(LANDING_ID_HEADER, id);
  const response = NextResponse.next({ request: { headers } });
  if (id !== existing) response.cookies.set({ name: LANDING_ID_COOKIE, value: id, path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  return response;
}

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  // The local account preview contains sample data and no billing actions.
  if (process.env.NODE_ENV === "development" && request.nextUrl.pathname === "/pro/manage" && request.nextUrl.searchParams.get("preview") === "ended") {
    return NextResponse.next();
  }
  return clerkProxy ? clerkProxy(request, event) : NextResponse.next();
}

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
