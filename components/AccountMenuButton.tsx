"use client";

import { UserButton } from "@clerk/nextjs";
import { CreditCard } from "lucide-react";

// The signed-in avatar, with "Account" (billing and plan, /pro/manage) inside
// its menu rather than as a second button beside it. A client component
// because UserButton's menu items are compound children (UserButton.Link),
// which a server component cannot dot into.
export default function AccountMenuButton({ accountHref }: { accountHref?: string | null }) {
  return (
    <UserButton>
      {accountHref && (
        <UserButton.MenuItems>
          <UserButton.Link label="Account" href={accountHref} labelIcon={<CreditCard size={16} aria-hidden="true" />} />
        </UserButton.MenuItems>
      )}
    </UserButton>
  );
}
