import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { accountRequired, isGatedPath } from "@/lib/accessGate";
import { SIGNUP_SOURCE_COOKIE, SIGNUP_SOURCE_MAX_AGE, cleanSignupSource, signupSourceCookieDomain } from "@/lib/signupSource";

// proxy.ts, not middleware.ts: Next 16 renamed the convention and deprecates
// the old name. A single function, default-exported, is what the file must
// provide (see node_modules/next/dist/docs — proxy.md).
//
// clerkMiddleware() establishes the session so auth() can be read further in.
// With accounts required (lib/accessGate.ts, NEPTUNE_ACCOUNT_REQUIRED), a
// signed-out reader who opens the forecast app at /california is sent to /,
// which shows them the same dashboard and asks for a free account when they
// pass the day's beach limit or reach a locked feature. Not auth.protect(): that would drop them on a bare Clerk
// sign-in form with no explanation. The query string travels with them (UTM tags from QR codes).
// app/[location]/page.tsx checks again on the server.
//
// Accounts not required: nothing is gated, as before. Pass-through when Clerk
// is unconfigured, so the site is unchanged until the keys exist.
const clerkProxy = isClerkConfigured()
  ? clerkMiddleware(async (auth, request) => {
      if (!accountRequired()) return;
      if (!isGatedPath(request.nextUrl.pathname)) return;
      if ((await auth()).userId) return;
      const landing = request.nextUrl.clone();
      landing.pathname = "/";
      return NextResponse.redirect(landing);
    })
  : null;

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  // The local account preview contains sample data and no billing actions.
  if (process.env.NODE_ENV === "development" && request.nextUrl.pathname === "/pro/manage" && request.nextUrl.searchParams.get("preview") === "ended") {
    return NextResponse.next();
  }
  const response = clerkProxy ? await clerkProxy(request, event) : undefined;
  return rememberSignupSource(request, response ?? NextResponse.next());
}

// First touch for signup_source (lib/signupSource.ts), set here as well as in
// the browser so a redirect that drops the query string cannot lose it. Never
// overwrites a saved one.
function rememberSignupSource(request: NextRequest, response: Response): Response {
  const source = cleanSignupSource(request.nextUrl.searchParams.get("utm_source"));
  if (!source || cleanSignupSource(request.cookies.get(SIGNUP_SOURCE_COOKIE)?.value)) return response;
  const domain = signupSourceCookieDomain(request.nextUrl.hostname);
  try {
    response.headers.append("Set-Cookie", `${SIGNUP_SOURCE_COOKIE}=${source}; Max-Age=${SIGNUP_SOURCE_MAX_AGE}; Path=/; SameSite=Lax`
      + (domain ? `; Domain=${domain}` : "") + (request.nextUrl.protocol === "https:" ? "; Secure" : ""));
  } catch {
    // A response with immutable headers; the browser-side copy still saves it.
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
