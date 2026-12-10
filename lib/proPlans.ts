// Client-safe: no Stripe or database imports. subscription.ts re-exports these.
//
// The two ways to buy. Cents, because that is the unit Stripe speaks and the
// unit the subscription row records — a float here would be the one place the
// figure could drift from what the reader was shown.
//
// Yearly is $50 against $60 for twelve months, so it saves $10 (17%). Worth
// naming on the button: a discount nobody can see is not a discount.
//
// Changing a price here also needs new Stripe prices (Stripe prices can't be
// edited): checkoutPrices() refuses any configured price whose amount doesn't
// match. Existing subscribers stay on the price they signed up at.
export const PRO_PLANS = {
  monthly: { cents: 500, interval: "month" as const, label: "$5/month" },
  yearly: { cents: 5000, interval: "year" as const, label: "$50/year" },
};

/** "$5", "$1.50": whole dollars without cents. */
export function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}

/** "$5/month" for any amount and interval, e.g. a subscriber's own price. */
export function priceLabel(cents: number, interval: "month" | "year"): string {
  return `${formatDollars(cents)}/${interval}`;
}

/** What yearly saves against twelve monthly payments, as a whole percent. */
export const YEARLY_SAVING_PERCENT = Math.round((1 - PRO_PLANS.yearly.cents / (PRO_PLANS.monthly.cents * 12)) * 100);
/** And in money. */
export const YEARLY_SAVING_CENTS = PRO_PLANS.monthly.cents * 12 - PRO_PLANS.yearly.cents;

export type ProPlan = keyof typeof PRO_PLANS;

// Every new Pro subscription starts with this many free days (Stripe trial).
// The card is collected up front and charged when the trial ends unless the
// subscriber cancels first. Not offered with promo codes, or to an account
// that has subscribed before.
export const PRO_TRIAL_DAYS = 14;
