import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { capturePostHogEvent } from "./posthogCapture";
import { NO_SIGNUP_SOURCE, SIGNUP_SOURCE_WINDOW_MS, cleanSignupSource } from "./signupSource";

// Saves signup_source (lib/signupSource.ts) to the Clerk account's public
// metadata, which only the server can write, and to the PostHog person, so
// sign-ups and Pro can both be counted by source.

type ClerkUserLike = { id: string; createdAt: number; publicMetadata: Record<string, unknown> };

/**
 * Save `source` as this account's signup_source, once. An account that
 * already has one keeps it; with `replaceNone`, "none" (no source was known
 * at sign-up) may still be replaced by a real one, which is how a Pro
 * checkout's source reaches an account made in another browser. Accounts older
 * than a day are left alone. Returns the source saved, or null if none was.
 */
export async function saveSignupSource(user: ClerkUserLike, raw: string | null, { replaceNone = false } = {}): Promise<string | null> {
  const existing = cleanSignupSource(user.publicMetadata?.signup_source as string | undefined);
  const source = cleanSignupSource(raw) ?? NO_SIGNUP_SOURCE;
  if (existing && !(replaceNone && existing === NO_SIGNUP_SOURCE && source !== NO_SIGNUP_SOURCE)) return null;
  if (!Number.isFinite(user.createdAt) || Date.now() - user.createdAt > SIGNUP_SOURCE_WINDOW_MS) return null;
  try {
    // Merges: other public metadata on the account is kept.
    await (await clerkClient()).users.updateUserMetadata(user.id, { publicMetadata: { signup_source: source } });
  } catch (error) {
    console.error("[signup-source] Clerk update failed:", error instanceof Error ? error.message : error);
    return null;
  }
  // Best-effort. Sent as the Clerk id, which is who PostHogIdentify says the
  // browser is, so the person gets signup_source next to their visits.
  await capturePostHogEvent({
    event: "signup_source_recorded",
    distinctId: user.id,
    dedupeKey: `${user.id}:${source}`,
    timestamp: new Date(),
    properties: { signup_source: source, board_location: "California" },
    set: { signup_source: source },
  });
  return source;
}
