import posthog from "posthog-js";

// The hidden fields every checkout form sends (components/DirectCheckout.tsx,
// components/StartCheckoutForm.tsx): one opaque attempt id, reused across
// retries and plan changes so Stripe returns the same checkout rather than a
// second one, and the PostHog distinct id, so the payment joins this
// visitor's funnel. No email is stored in browser storage, and storage may be
// unavailable in private browsers.
let attempt = "";
export function fillCheckoutFields(form: HTMLFormElement | null) {
  if (!attempt) {
    try {
      attempt = localStorage.getItem("neptune_checkout_attempt") || crypto.randomUUID();
      localStorage.setItem("neptune_checkout_attempt", attempt);
    } catch { attempt = crypto.randomUUID(); }
  }
  const fields = form?.elements;
  const token = fields?.namedItem("attempt");
  const analytics = fields?.namedItem("ph_id");
  if (token instanceof HTMLInputElement) token.value = attempt;
  if (analytics instanceof HTMLInputElement) analytics.value = posthog.get_distinct_id() ?? "";
}
