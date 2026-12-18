import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { isClerkConfigured } from "@/lib/clerkConfig";
import { accountRequired, isGatedPath } from "@/lib/accessGate";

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
