/**
 * Checkout and portal API handlers.
 * Mount in your server:
 *   POST /api/subscribe          → createCheckoutHandler
 *   POST /api/manage             → createPortalHandler
 *   GET  /api/subscription       → getSubscriptionHandler
 *   GET  /api/usage              → getUsageHandler
 *   POST /api/keys               → createApiKeyHandler (Pro only)
 */

import { createHash, randomBytes } from 'crypto'
import { createCheckoutSession, createPortalSession } from '../stripe.js'
import {
  findUserByEmail,
  getSubscription,
  getUsage,
  currentBillingPeriod,
  createApiKey,
  upsertUser,
} from '../db/client.js'
import { PLANS, getPlan } from '../plans.js'
import { checkGate, requireGate } from '../gate.js'
import type { PlanId } from '../plans.js'
import type { BillingInterval } from '../stripe.js'

// ── Subscribe ─────────────────────────────────────────────────

export async function createCheckoutHandler(body: {
  planId: PlanId
  interval: BillingInterval
  email: string
  successUrl: string
  cancelUrl: string
}): Promise<{ url: string }> {
  if (body.planId === 'free') {
    throw Object.assign(new Error('No checkout required for free plan'), { status: 400 })
  }

  const user = await findUserByEmail(body.email)
  const session = await createCheckoutSession({
    planId: body.planId,
    interval: body.interval,
    userEmail: body.email,
    stripeCustomerId: user?.stripeCustomerId ?? undefined,
    successUrl: body.successUrl,
    cancelUrl: body.cancelUrl,
  })

  return { url: session.url }
}

// ── Manage subscription (Stripe portal) ──────────────────────

export async function createPortalHandler(body: {
  email: string
  returnUrl: string
}): Promise<{ url: string }> {
  const user = await findUserByEmail(body.email)
  if (!user?.stripeCustomerId) {
    throw Object.assign(new Error('No active subscription found'), { status: 404 })
  }

  const url = await createPortalSession({
    stripeCustomerId: user.stripeCustomerId,
    returnUrl: body.returnUrl,
  })

  return { url }
}

// ── Get subscription status ───────────────────────────────────

export async function getSubscriptionHandler(email: string): Promise<{
  plan: PlanId
  status: string
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd: boolean
  trialEnd: Date | null
  usage: { transforms: number; limit: number | null }
}> {
  const user = await findUserByEmail(email)
  if (!user) {
    return {
      plan: 'free',
      status: 'active',
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      trialEnd: null,
      usage: { transforms: 0, limit: PLANS.free.limits.transformsPerMonth },
    }
  }

  const sub = await getSubscription(user.id)
  const planId: PlanId = sub?.status === 'active' || sub?.status === 'trialing'
    ? sub.plan
    : 'free'
  const usage = await getUsage(user.id, currentBillingPeriod())
  const transforms = usage.find(u => u.action === 'transform')?.count ?? 0

  return {
    plan: planId,
    status: sub?.status ?? 'active',
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    trialEnd: sub?.trialEnd ?? null,
    usage: {
      transforms,
      limit: PLANS[planId].limits.transformsPerMonth,
    },
  }
}

// ── Usage summary ─────────────────────────────────────────────

export async function getUsageHandler(email: string): Promise<{
  period: string
  transforms: { used: number; limit: number | null; remaining: number | null }
}> {
  const user = await findUserByEmail(email)
  if (!user) {
    return {
      period: currentBillingPeriod(),
      transforms: { used: 0, limit: 3, remaining: 3 },
    }
  }

  const sub = await getSubscription(user.id)
  const planId: PlanId = sub?.status === 'active' || sub?.status === 'trialing'
    ? sub.plan
    : 'free'
  const limit = PLANS[planId].limits.transformsPerMonth

  const usage = await getUsage(user.id, currentBillingPeriod())
  const used = usage.find(u => u.action === 'transform')?.count ?? 0

  return {
    period: currentBillingPeriod(),
    transforms: {
      used,
      limit,
      remaining: limit === null ? null : Math.max(0, limit - used),
    },
  }
}

// ── API Key management (Pro only) ─────────────────────────────

export async function createApiKeyHandler(email: string, name: string): Promise<{
  key: string
  prefix: string
}> {
  const user = await findUserByEmail(email)
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 })

  await requireGate(user.id, { type: 'api_access' })

  // Generate a cryptographically secure key
  const rawKey = `f2e_${randomBytes(32).toString('hex')}`
  const keyHash = createHash('sha256').update(rawKey).digest('hex')
  const keyPrefix = rawKey.slice(0, 12)

  await createApiKey(user.id, name, keyHash, keyPrefix)

  return { key: rawKey, prefix: keyPrefix }
}

// ── Middleware: authenticate API key ─────────────────────────

export async function authenticateApiKey(authHeader: string | undefined): Promise<{
  userId: string
} | null> {
  if (!authHeader?.startsWith('Bearer f2e_')) return null

  const rawKey = authHeader.slice(7)
  const keyHash = createHash('sha256').update(rawKey).digest('hex')

  const { findApiKey } = await import('../db/client.js')
  const record = await findApiKey(keyHash)
  if (!record) return null

  return { userId: record.userId }
}
