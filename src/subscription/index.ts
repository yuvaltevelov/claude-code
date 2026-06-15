// Plans and feature definitions
export {
  PLANS,
  PLAN_ORDER,
  getPlan,
  formatPrice,
  planSupports,
  planAllowsStage,
  planAllowsExport,
} from './plans.js'
export type { PlanId, Plan, PlanLimits } from './plans.js'

// Types
export type {
  User,
  Subscription,
  SubscriptionStatus,
  UsageRecord,
  UsageAction,
  GateResult,
  CheckoutSession,
} from './types.js'

// Feature gate — import these in every gated API handler
export { checkGate, requireGate, GateError } from './gate.js'
export type { GateableAction } from './gate.js'

// Stripe helpers
export {
  createCheckoutSession,
  createPortalSession,
  constructWebhookEvent,
  mapStripeStatus,
  stripePlanFromPriceId,
} from './stripe.js'

// Database client
export {
  findUserByEmail,
  findUserByStripeCustomer,
  upsertUser,
  getSubscription,
  upsertSubscription,
  cancelSubscription,
  incrementUsage,
  getUsage,
  currentBillingPeriod,
  markEventProcessed,
  createApiKey,
  findApiKey,
} from './db/client.js'

// API handlers — mount these in your server
export { handleStripeWebhook } from './api/webhook.js'
export {
  createCheckoutHandler,
  createPortalHandler,
  getSubscriptionHandler,
  getUsageHandler,
  createApiKeyHandler,
  authenticateApiKey,
} from './api/checkout.js'
