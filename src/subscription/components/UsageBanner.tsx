/**
 * UsageBanner — shows remaining transforms and upgrade nudge.
 * Render at the top of the app for logged-in users on Free/Premium.
 */

import React from 'react'
import type { PlanId } from '../plans.js'
import { PLANS } from '../plans.js'

interface UsageBannerProps {
  planId: PlanId
  transformsUsed: number
  transformsLimit: number | null  // null = unlimited
  onUpgrade: () => void
}

export function UsageBanner({
  planId,
  transformsUsed,
  transformsLimit,
  onUpgrade,
}: UsageBannerProps) {
  // Pro users with unlimited quota — show nothing
  if (transformsLimit === null) return null

  const remaining = Math.max(0, transformsLimit - transformsUsed)
  const pct = Math.min(100, (transformsUsed / transformsLimit) * 100)
  const isExhausted = remaining === 0
  const isLow = remaining <= Math.ceil(transformsLimit * 0.2)

  if (!isLow && !isExhausted) return null   // only show when approaching limit

  return (
    <div
      className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm ${
        isExhausted
          ? 'bg-red-950 border border-red-800 text-red-300'
          : 'bg-amber-950 border border-amber-800 text-amber-300'
      }`}
    >
      <div className="flex items-center gap-3">
        <span>{isExhausted ? '⚠️' : '⚡'}</span>
        <div>
          <span className="font-semibold">
            {isExhausted
              ? `You've used all ${transformsLimit} transforms this month`
              : `${remaining} transform${remaining === 1 ? '' : 's'} remaining this month`}
          </span>
          {isExhausted && (
            <span className="ml-2 text-red-400">
              — resets on the 1st
            </span>
          )}
        </div>
      </div>
      <button
        onClick={onUpgrade}
        className={`ml-4 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
          isExhausted
            ? 'bg-red-500 text-white hover:bg-red-400'
            : 'bg-amber-500 text-amber-950 hover:bg-amber-400'
        }`}
      >
        Upgrade to {planId === 'free' ? 'Premium' : 'Pro'}
      </button>
    </div>
  )
}

interface UpgradePromptProps {
  reason: string
  requiredPlan: PlanId
  onUpgrade: () => void
  onDismiss?: () => void
}

export function UpgradePrompt({
  reason,
  requiredPlan,
  onUpgrade,
  onDismiss,
}: UpgradePromptProps) {
  const plan = PLANS[requiredPlan]

  return (
    <div className="rounded-xl border border-indigo-800 bg-indigo-950/50 p-5">
      <div className="flex items-start gap-3">
        <span className="text-2xl">🔒</span>
        <div className="flex-1">
          <p className="font-semibold text-white">{reason}</p>
          <p className="mt-1 text-sm text-indigo-300">
            Available on the <strong>{plan.name}</strong> plan —{' '}
            {plan.monthlyPrice === 0 ? 'free' : `$${plan.monthlyPrice / 100}/mo`}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={onUpgrade}
              className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 transition-colors"
            >
              {plan.ctaLabel}
            </button>
            {onDismiss && (
              <button
                onClick={onDismiss}
                className="rounded-lg px-4 py-2 text-sm text-indigo-400 hover:text-white transition-colors"
              >
                Maybe later
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
