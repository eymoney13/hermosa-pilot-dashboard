import "server-only";
import { CheckoutError } from "./checkoutError";
import { stripe, PRO_PLANS, type ProPlan, type Stripe } from "./subscription";

// Never fall back to inline prices: coupon product restrictions depend on these
// stable products. Validate both plans so a misconfigured annual price cannot
// silently share the monthly product and redeem its discounts.
// A successful check is remembered for a few minutes: checking is two Stripe
// round trips on every checkout click, and what it checks cannot change. A
// Stripe price's amount, currency, interval, mode and product are fixed when
// it is created; the only thing that can change is a price or product being
// archived, and Stripe itself refuses to open a checkout on one of those.
// Only success is cached, keyed by the price ids and the key's mode, so a
// changed id or a test/live switch is checked afresh and a bad configuration
// fails on every attempt.
const VALIDATED_FOR_MS = 5 * 60_000;
let validated: { key: string; until: number } | null = null;

/** Forget the cached check (tests that change prices in place). */
export function resetCheckoutPricesCache() { validated = null; }

export async function checkoutPrices(): Promise<Record<ProPlan, string>> {
  const ids = {
    monthly: process.env.STRIPE_PRO_MONTHLY_PRICE_ID,
    yearly: process.env.STRIPE_PRO_YEARLY_PRICE_ID,
  };
  for (const id of Object.values(ids)) {
    if (!id || !/^price_[A-Za-z0-9]+$/.test(id)) throw new CheckoutError("configuration", "Stripe checkout prices are not configured");
  }
  const live = process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_") ?? false;
  const key = `${ids.monthly}|${ids.yearly}|${live}`;
  if (validated?.key === key && validated.until > Date.now()) return ids as Record<ProPlan, string>;
  const plans = ["monthly", "yearly"] as const;
  const retrieved = await Promise.all(plans.map((plan) => stripe().prices.retrieve(ids[plan]!, { expand: ["product"] })));
  const products: string[] = [];
  plans.forEach((plan, i) => {
    const price = retrieved[i];
    const product = price.product as Stripe.Product | Stripe.DeletedProduct;
    if (!price.active || price.livemode !== live ||
        price.currency !== "usd" || price.unit_amount !== PRO_PLANS[plan].cents ||
        price.type !== "recurring" || price.recurring?.interval !== PRO_PLANS[plan].interval ||
        price.recurring.interval_count !== 1 || price.recurring.usage_type !== "licensed" ||
        typeof product === "string" || product.deleted || !product.active) {
      throw new CheckoutError("configuration", `Invalid Stripe ${plan} checkout price`);
    }
    products.push(product.id);
  });
  if (products[0] === products[1]) throw new CheckoutError("configuration", "Monthly and annual checkout require separate Stripe products");
  validated = { key, until: Date.now() + VALIDATED_FOR_MS };
  return ids as Record<ProPlan, string>;
}

/**
 * The monthly price the main checkout opens on, so Stripe can offer the switch
 * to yearly on its own page (a Checkout "subscription upsell", configured on
 * this price in the Stripe Dashboard). Stripe requires the upsell's two prices
 * to share a product, so this is a second monthly price on the YEARLY
 * product. The original monthly price, on its own product, stays for promo
 * redemptions: coupons are restricted to that product, and a coupon would
 * otherwise follow the reader into a yearly upsell.
 *
 * null when STRIPE_PRO_MONTHLY_UPSELL_PRICE_ID is unset: checkout then uses
 * the plain monthly price and Stripe shows no switch.
 */
export async function monthlyUpsellPrice(yearlyPriceId: string): Promise<string | null> {
  const id = process.env.STRIPE_PRO_MONTHLY_UPSELL_PRICE_ID;
  if (!id) return null;
  if (!/^price_[A-Za-z0-9]+$/.test(id)) throw new CheckoutError("configuration", "Invalid Stripe monthly upsell price");
  const [price, yearly] = await Promise.all([
    stripe().prices.retrieve(id),
    stripe().prices.retrieve(yearlyPriceId),
  ]);
  const product = (p: Stripe.Price) => typeof p.product === "string" ? p.product : p.product.id;
  if (!price.active || price.livemode !== process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_") ||
      price.currency !== "usd" || price.unit_amount !== PRO_PLANS.monthly.cents ||
      price.type !== "recurring" || price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 ||
      price.recurring.usage_type !== "licensed" || product(price) !== product(yearly)) {
    throw new CheckoutError("configuration", "Invalid Stripe monthly upsell price");
  }
  return id;
}
