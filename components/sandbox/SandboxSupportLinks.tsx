import Link from "next/link";
import InstagramLink from "@/components/InstagramLink";
// The underline sits on each policy link rather than on the nav: decoration on
// a parent propagates to every inline child and cannot be switched off by one,
// and the Instagram link deliberately carries no underline.
export default function SandboxSupportLinks() {
  return <nav aria-label="Support and policies" className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-sm [&>a:not(:last-child)]:underline [&>a]:underline-offset-4"><a href="mailto:ethan@projectneptune.co">Support</a><Link href="/california/terms">Subscriptions & refunds</Link><Link href="/california/privacy">Privacy</Link><InstagramLink /></nav>;
}
