import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { subscriptionDb } from "./subscription";
import { summarizeAccounts, type AccountSubscriptionRow, type AccountUser } from "./accountSummary";

// Everyone with an account (Clerk) next to what they pay for (Neon), for
// /admin/accounts. Read-only: nothing here writes to either service.

const PAGE = 500;

async function allUsers(): Promise<AccountUser[]> {
  const client = await clerkClient();
  const users: AccountUser[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, totalCount } = await client.users.getUserList({ limit: PAGE, offset, orderBy: "-created_at" });
    for (const u of data) {
      users.push({
        id: u.id,
        email: u.primaryEmailAddress?.emailAddress ?? u.emailAddresses[0]?.emailAddress ?? null,
        name: [u.firstName, u.lastName].filter(Boolean).join(" ") || null,
        createdAt: u.createdAt,
        lastActiveAt: u.lastActiveAt ?? u.lastSignInAt ?? null,
      });
    }
    if (data.length < PAGE || users.length >= totalCount) return users;
  }
}

async function subscriptionRows(): Promise<AccountSubscriptionRow[]> {
  return (await subscriptionDb()`
    SELECT clerk_user_id, status, plan, price_cents, current_period_end,
           promo_access_ends_at, created_at, updated_at
      FROM pro_subscriptions
     WHERE clerk_user_id IS NOT NULL
  `) as AccountSubscriptionRow[];
}

export async function loadAccountSummary() {
  const [users, rows] = await Promise.all([allUsers(), subscriptionRows()]);
  return summarizeAccounts(users, rows);
}
