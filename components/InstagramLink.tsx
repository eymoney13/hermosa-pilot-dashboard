export const INSTAGRAM_URL = "https://www.instagram.com/projneptune/";
export const INSTAGRAM_HANDLE = "@projneptune";

// lucide-react 1.x dropped brand marks, so the glyph is drawn inline. It is
// the standard single-colour Instagram mark (rounded square, lens, flash dot)
// and takes currentColor, so it sits in whatever footer colour surrounds it
// instead of shouting in the gradient brand colours.
export function InstagramIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.25" />
      <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Icon plus handle rather than icon alone: the handle is what someone types
// into the app when they find us on a phone later, and it gives the link a
// readable name. No underline, so it reads as a social link rather than one
// more policy link beside Support and Privacy.
export default function InstagramLink({ className = "" }: { className?: string }) {
  return (
    <a
      href={INSTAGRAM_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Project Neptune on Instagram (${INSTAGRAM_HANDLE}, opens in a new tab)`}
      className={`inline-flex min-h-11 items-center gap-1.5 no-underline! transition-opacity hover:opacity-70 ${className}`}
    >
      <InstagramIcon />
      <span>{INSTAGRAM_HANDLE}</span>
    </a>
  );
}
