"use client";

import { ClerkProvider } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import PostHogIdentify from "./PostHogIdentify";
import SignupSourceSync from "./SignupSourceSync";

export default function DashboardClerkProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inSandbox = ["/sandbox", "/california", "/pro"].some(path => pathname === path || pathname?.startsWith(`${path}/`));

  // Clerk configures UserButton sign-out at the provider level. Preserve the
  // default on other boards; California readers go to /, which is the landing
  // page when accounts are required and the forecast app when they are not.
  return (
    // "Manage profile", not Clerk's "Manage account": the avatar menu also has
    // our own "Account" (plan and billing), and the two must not read alike.
    <ClerkProvider afterSignOutUrl={inSandbox ? "/" : undefined} localization={{ userButton: { action__manageAccount: "Manage profile" } }}>
      <PostHogIdentify />
      <SignupSourceSync />
      {children}
    </ClerkProvider>
  );
}
