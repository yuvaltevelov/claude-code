import type { PlanId } from './plans.js'

export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'cancelled'
  | 'incomplete'
  | 'paused'

export interface User {
  id: string
  email: string
  stripeCustomerId: string | null
  createdAt: Date
}

export interface Subscription {
  id: string
  userId: string
  stripeSubscriptionId: string | null
  plan: PlanId
  status: SubscriptionStatus
  currentPeriodStart: Date | null
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd: boolean
  trialEnd: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface UsageRecord {
  userId: string
  action: UsageAction
  billingPeriod: string    // 'YYYY-MM'
  count: number
}

export type UsageAction = 'transform' | 'export' | 'api_call'

// What the app needs at runtime for a logged-in user
export interface UserSession {
  user: User
  subscription: Subscription
  usage: UsageRecord[]
}

// Result from the feature gate check
export interface GateResult {
  allowed: boolean
  reason?: string
  upgradeRequired?: PlanId  // which plan to upgrade to
  usageRemaining?: number   // transforms left this month, or null for unlimited
}

// Stripe checkout session response
export interface CheckoutSession {
  url: string
  sessionId: string
}

// Stripe webhook event types we handle
export type StripeWebhookEventType =
  | 'customer.subscription.created'
  | 'customer.subscription.updated'
  | 'customer.subscription.deleted'
  | 'invoice.payment_succeeded'
  | 'invoice.payment_failed'
  | 'checkout.session.completed'
  | 'customer.subscription.trial_will_end'
