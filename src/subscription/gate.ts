/**
 * Feature gate — single function that answers "can this user do X?"
 * Only gates features that are actually implemented in the pipeline.
 */

import { PLANS, planAllowsExport, planAllowsStage } from './plans.js'
import { getSubscription, getUsage, currentBillingPeriod } from './db/client.js'
import type { GateResult } from './types.js'
import type { PlanId, PlanLimits } from './plans.js'

// Only real, implemented gatable actions
export type GateableAction =
  | { type: 'transform' }
  | { type: 'stage'; stage: PlanLimits['pipelineStages'][number] }
  | { type: 'export'; format: PlanLimits['exports'][number] }
  | { type: 'api_access' }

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

    default:
      return { allowed: false, reason: 'Unknown action' }
  }
}

export async function requireGate(userId: string, action: GateableAction): Promise<void> {
  const result = await checkGate(userId, action)
  if (!result.allowed) {
    throw new GateError(
      result.reason ?? 'Feature not available on your current plan',
      result.upgradeRequired,
    )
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
