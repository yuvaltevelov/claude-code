/**
 * Stripe integration: checkout sessions, customer portal, webhook parsing.
 * Never import Stripe in app code — always go through this module.
 */

import Stripe from 'stripe'
import { PLANS } from './plans.js'
import type { PlanId } from './plans.js'
import type { CheckoutSession } from './types.js'

let _stripe: Stripe | null = null

export function getStripe(): Stripe {
  if (!_stripe) {
    const key = process.env.STRIPE_SECRET_KEY
    if (!key) throw new Error('STRIPE_SECRET_KEY environment variable is required')
    _stripe = new Stripe(key, { apiVersion: '2025-05-28.basil' })
  }
  return _stripe
}

export type BillingInterval = 'monthly' | 'annual'

// ── Checkout ─────────────────────────────────────────────────

export async function createCheckoutSession(opts: {
  planId: PlanId
  interval: BillingInterval
  userEmail: string
  stripeCustomerId?: string
  successUrl: string
  cancelUrl: string
}): Promise<CheckoutSession> {
  const plan = PLANS[opts.planId]
  if (opts.planId === 'free') throw new Error('No checkout required for free plan')

  const priceId =
    opts.interval === 'annual'
      ? plan.stripePriceIdAnnual
      : plan.stripePriceIdMonthly

  if (!priceId) throw new Error(`No Stripe price ID configured for ${opts.planId} ${opts.interval}`)

  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    customer: opts.stripeCustomerId,
    customer_email: opts.stripeCustomerId ? undefined : opts.userEmail,
    line_items: [{ price: priceId, quantity: 1 }],
    subscription_data: {
      trial_period_days: 14,  // 14-day free trial on all paid plans
      metadata: { planId: opts.planId },
    },
    allow_promotion_codes: true,
    billing_address_collection: 'auto',
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    metadata: { planId: opts.planId, userEmail: opts.userEmail },
  })

  return { url: session.url!, sessionId: session.id }
}

// ── Customer Portal (manage/cancel subscription) ─────────────

export async function createPortalSession(opts: {
  stripeCustomerId: string
  returnUrl: string
}): Promise<string> {
  const session = await getStripe().billingPortal.sessions.create({
    customer: opts.stripeCustomerId,
    return_url: opts.returnUrl,
  })
  return session.url
}

// ── Webhook ──────────────────────────────────────────────────

export function constructWebhookEvent(
  payload: Buffer,
  signature: string,
): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET environment variable is required')
  return getStripe().webhooks.constructEvent(payload, signature, secret)
}

// ── Helpers ──────────────────────────────────────────────────

export async function getOrCreateCustomer(email: string): Promise<string> {
  const existing = await getStripe().customers.list({ email, limit: 1 })
  if (existing.data.length > 0) return existing.data[0]!.id

  const customer = await getStripe().customers.create({ email })
  return customer.id
}

export function stripePlanFromPriceId(priceId: string): PlanId | null {
  for (const [id, plan] of Object.entries(PLANS)) {
    if (
      plan.stripePriceIdMonthly === priceId ||
      plan.stripePriceIdAnnual === priceId
    ) {
      return id as PlanId
    }
  }
  return null
}

// Map Stripe subscription status → our status type
export function mapStripeStatus(
  status: Stripe.Subscription.Status,
): 'active' | 'trialing' | 'past_due' | 'cancelled' | 'incomplete' | 'paused' {
  const map: Record<Stripe.Subscription.Status, ReturnType<typeof mapStripeStatus>> = {
    active: 'active',
    trialing: 'trialing',
    past_due: 'past_due',
    canceled: 'cancelled',
    incomplete: 'incomplete',
    incomplete_expired: 'cancelled',
    unpaid: 'past_due',
    paused: 'paused',
  }
  return map[status] ?? 'incomplete'
}
