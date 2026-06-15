/**
 * Feature gate — single function that answers "can this user do X?"
 * Call this before every gated operation. Never duplicate plan logic elsewhere.
 */

import { PLANS, planAllowsExport, planAllowsStage } from './plans.js'
import { getSubscription, getUsage, currentBillingPeriod } from './db/client.js'
import type { GateResult } from './types.js'
import type { PlanId, PlanLimits } from './plans.js'

export type GateableAction =
  | { type: 'transform' }
  | { type: 'stage'; stage: PlanLimits['pipelineStages'][number] }
  | { type: 'export'; format: PlanLimits['exports'][number] }
  | { type: 'api_access' }
  | { type: 'webhooks' }
  | { type: 'custom_prompts' }
  | { type: 'white_label' }
  | { type: 'team_seat' }

export async function checkGate(
  userId: string,
  action: GateableAction,
): Promise<GateResult> {
  const sub = await getSubscription(userId)
  const planId: PlanId = sub?.status === 'active' || sub?.status === 'trialing'
    ? (sub.plan as PlanId)
    : 'free'

  const plan = PLANS[planId]

  switch (action.type) {
    case 'transform': {
      const limit = plan.limits.transformsPerMonth
      if (limit === null) return { allowed: true }

      const usage = await getUsage(userId, currentBillingPeriod())
      const used = usage.find(u => u.action === 'transform')?.count ?? 0
      const remaining = limit - used

      if (remaining <= 0) {
        return {
          allowed: false,
          reason: `You've used all ${limit} transforms this month on the ${plan.name} plan.`,
          upgradeRequired: planId === 'free' ? 'premium' : 'pro',
          usageRemaining: 0,
        }
      }

      return { allowed: true, usageRemaining: remaining }
    }

    case 'stage': {
      if (planAllowsStage(planId, action.stage)) return { allowed: true }
      return {
        allowed: false,
        reason: `The "${action.stage}" stage requires the Premium plan or higher.`,
        upgradeRequired: 'premium',
      }
    }

    case 'export': {
      if (planAllowsExport(planId, action.format)) return { allowed: true }
      const upgradeRequired: PlanId =
        action.format === 'linear' || action.format === 'architecture' ? 'pro' : 'premium'
      return {
        allowed: false,
        reason: `${action.format.toUpperCase()} export requires the ${PLANS[upgradeRequired].name} plan.`,
        upgradeRequired,
      }
    }

    case 'api_access': {
      if (plan.limits.apiAccess) return { allowed: true }
      return {
        allowed: false,
        reason: 'API access is available on the Pro plan.',
        upgradeRequired: 'pro',
      }
    }

    case 'webhooks': {
      if (plan.limits.webhooks) return { allowed: true }
      return {
        allowed: false,
        reason: 'Webhook integrations require the Pro plan.',
        upgradeRequired: 'pro',
      }
    }

    case 'custom_prompts': {
      if (plan.limits.customSystemPrompts) return { allowed: true }
      return {
        allowed: false,
        reason: 'Custom system prompts are available on the Pro plan.',
        upgradeRequired: 'pro',
      }
    }

    case 'white_label': {
      if (plan.limits.whiteLabelPRD) return { allowed: true }
      return {
        allowed: false,
        reason: 'White-label PRDs require the Pro plan.',
        upgradeRequired: 'pro',
      }
    }

    case 'team_seat': {
      // Team seats: always allowed on pro, never on free/premium for extra members
      if (plan.limits.teamSeats > 1) return { allowed: true }
      return {
        allowed: false,
        reason: 'Team seats are available on the Pro plan (up to 5 members).',
        upgradeRequired: 'pro',
      }
    }

    default:
      return { allowed: false, reason: 'Unknown action' }
  }
}

// Convenience: throw if not allowed (for use in server handlers)
export async function requireGate(userId: string, action: GateableAction): Promise<void> {
  const result = await checkGate(userId, action)
  if (!result.allowed) {
    const err = new GateError(
      result.reason ?? 'Feature not available on your current plan',
      result.upgradeRequired,
    )
    throw err
  }
}

export class GateError extends Error {
  constructor(
    message: string,
    public readonly upgradeRequired?: PlanId,
  ) {
    super(message)
    this.name = 'GateError'
  }
}
