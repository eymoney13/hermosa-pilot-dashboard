"use server";

import { auth, clerkClient } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { SIGNUP_SOURCE_COOKIE, cleanSignupSource } from "@/lib/signupSource";
import { saveSignupSource } from "@/lib/signupSourceRecord";

/**
 * Called by components/SignupSourceSync.tsx once a new account is signed in.
 * The source comes from the first-party cookie when there is one; the value
 * the browser passes (its localStorage copy) is only a fallback. Either way it
 * is a marketing label a reader could type into a URL themselves, so it is
 * only shape-checked, and it can only be written once, to the caller's own
 * account, within a day of that account being made.
 */
export async function recordSignupSource(fromBrowser: string | null): Promise<string | null> {
  const { userId } = await auth();
  if (!userId) return null;
  const user = await (await clerkClient()).users.getUser(userId);
  const cookie = cleanSignupSource((await cookies()).get(SIGNUP_SOURCE_COOKIE)?.value);
  return saveSignupSource(user, cookie ?? cleanSignupSource(fromBrowser));
}
