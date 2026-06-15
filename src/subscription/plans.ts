/**
 * Single source of truth for all plan definitions, limits, and feature flags.
 * Import this everywhere — never hardcode plan names or limits elsewhere.
 */

export type PlanId = 'free' | 'premium' | 'pro'

export interface PlanLimits {
  transformsPerMonth: number | null  // null = unlimited
  pipelineStages: ('distill' | 'strategize' | 'architect' | 'plan')[]
  exports: ('prd' | 'sprint' | 'linear' | 'architecture')[]
  apiAccess: boolean
}

export interface Plan {
  id: PlanId
  name: string
  tagline: string
  monthlyPrice: number        // USD cents
  annualPrice: number         // USD cents per month (billed annually)
  stripePriceIdMonthly: string
  stripePriceIdAnnual: string
  limits: PlanLimits
  highlighted: boolean        // show "most popular" badge
  ctaLabel: string
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'Validate your idea in seconds',
    monthlyPrice: 0,
    annualPrice: 0,
    stripePriceIdMonthly: '',  // no Stripe price needed for free
    stripePriceIdAnnual: '',
    ctaLabel: 'Start for free',
    highlighted: false,
    limits: {
      transformsPerMonth: 3,
      pipelineStages: ['distill', 'strategize'],
      exports: [],
      apiAccess: false,
    },
  },

  premium: {
    id: 'premium',
    name: 'Premium',
    tagline: 'Ship faster with a full execution plan',
    monthlyPrice: 2900,        // $29/month
    annualPrice: 1900,         // $19/month billed annually
    stripePriceIdMonthly: process.env.STRIPE_PREMIUM_MONTHLY_PRICE_ID ?? '',
    stripePriceIdAnnual: process.env.STRIPE_PREMIUM_ANNUAL_PRICE_ID ?? '',
    ctaLabel: 'Start Premium',
    highlighted: true,
    limits: {
      transformsPerMonth: 20,
      pipelineStages: ['distill', 'strategize', 'architect', 'plan'],
      exports: ['prd', 'sprint'],
      apiAccess: false,
    },
  },

  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'Unlimited transforms, full output, API access',
    monthlyPrice: 9900,        // $99/month
    annualPrice: 7900,         // $79/month billed annually
    stripePriceIdMonthly: process.env.STRIPE_PRO_MONTHLY_PRICE_ID ?? '',
    stripePriceIdAnnual: process.env.STRIPE_PRO_ANNUAL_PRICE_ID ?? '',
    ctaLabel: 'Go Pro',
    highlighted: false,
    limits: {
      transformsPerMonth: null,  // unlimited
      pipelineStages: ['distill', 'strategize', 'architect', 'plan'],
      exports: ['prd', 'sprint', 'linear', 'architecture'],
      apiAccess: true,
    },
  },
}

export const PLAN_ORDER: PlanId[] = ['free', 'premium', 'pro']

export function getPlan(id: PlanId): Plan {
  return PLANS[id]
}

export function formatPrice(cents: number): string {
  if (cents === 0) return 'Free'
  return `$${(cents / 100).toFixed(0)}/mo`
}

// Feature gate check — returns true if the plan supports this feature
export function planSupports(
  planId: PlanId,
  feature: keyof Pick<PlanLimits, 'apiAccess'>,
): boolean {
  return PLANS[planId].limits[feature]
}

export function planAllowsStage(
  planId: PlanId,
  stage: PlanLimits['pipelineStages'][number],
): boolean {
  return PLANS[planId].limits.pipelineStages.includes(stage)
}

export function planAllowsExport(
  planId: PlanId,
  exportType: PlanLimits['exports'][number],
): boolean {
  return (PLANS[planId].limits.exports as string[]).includes(exportType)
}
