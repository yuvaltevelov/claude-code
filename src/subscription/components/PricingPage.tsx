/**
 * Pricing page component — works in Next.js, Vite, or any React app.
 * Styling: Tailwind CSS classes.
 *
 * Usage:
 *   <PricingPage onSelectPlan={(planId, interval) => router.push(`/checkout?plan=${planId}&interval=${interval}`)} />
 */

import React, { useState } from 'react'
import { PLANS, PLAN_ORDER, formatPrice } from '../plans.js'
import type { PlanId } from '../plans.js'

interface PricingPageProps {
  currentPlan?: PlanId
  onSelectPlan: (planId: PlanId, interval: 'monthly' | 'annual') => void
  onManagePlan?: () => void
}

// Only features that actually exist in the pipeline
interface FeatureRow {
  label: string
  free: string | boolean
  premium: string | boolean
  pro: string | boolean
}

const FEATURE_ROWS: FeatureRow[] = [
  // Transforms
  { label: 'Transforms / month', free: '3', premium: '20', pro: 'Unlimited' },

  // Pipeline stages
  { label: 'Idea distillation', free: true, premium: true, pro: true },
  { label: 'Product strategy + user stories', free: true, premium: true, pro: true },
  { label: 'Technical architecture', free: false, premium: true, pro: true },
  { label: 'Sprint plan + task breakdown', free: false, premium: true, pro: true },

  // Exports (all implemented in format.ts)
  { label: 'README summary', free: true, premium: true, pro: true },
  { label: 'PRD export (.md)', free: false, premium: true, pro: true },
  { label: 'Sprint plan export (.md)', free: false, premium: true, pro: true },
  { label: 'Linear / Jira tickets (.json)', free: false, premium: false, pro: true },
  { label: 'Architecture diagram (Mermaid)', free: false, premium: false, pro: true },

  // API
  { label: 'REST API access', free: false, premium: false, pro: true },

  // Support
  { label: 'Support', free: 'Community', premium: 'Email', pro: 'Priority' },
]

export function PricingPage({ currentPlan, onSelectPlan, onManagePlan }: PricingPageProps) {
  const [interval, setInterval] = useState<'monthly' | 'annual'>('monthly')

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {/* Header */}
      <div className="mx-auto max-w-5xl px-4 pt-20 pb-12 text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-indigo-400 mb-3">
          Pricing
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Turn any idea into a shipped product
        </h1>
        <p className="mt-4 text-lg text-gray-400 max-w-2xl mx-auto">
          From a 3am brain dump to a sprint plan, PRD, and Linear tickets — in under 60 seconds.
        </p>

        {/* Interval toggle */}
        <div className="mt-8 inline-flex items-center gap-3 rounded-full bg-gray-900 p-1">
          <button
            onClick={() => setInterval('monthly')}
            className={`rounded-full px-5 py-2 text-sm font-medium transition-all ${
              interval === 'monthly'
                ? 'bg-white text-gray-900 shadow'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setInterval('annual')}
            className={`rounded-full px-5 py-2 text-sm font-medium transition-all flex items-center gap-2 ${
              interval === 'annual'
                ? 'bg-white text-gray-900 shadow'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Annual
            <span className="rounded-full bg-green-500 px-2 py-0.5 text-xs font-bold text-white">
              Save 35%
            </span>
          </button>
        </div>
      </div>

      {/* Plan cards */}
      <div className="mx-auto max-w-5xl px-4 pb-16">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {PLAN_ORDER.map(planId => (
            <PlanCard
              key={planId}
              planId={planId}
              interval={interval}
              isCurrent={currentPlan === planId}
              onSelect={() => onSelectPlan(planId, interval)}
              onManage={onManagePlan}
            />
          ))}
        </div>

        <p className="mt-6 text-center text-sm text-gray-500">
          All paid plans include a <strong className="text-gray-300">14-day free trial</strong>.
          No credit card required to start. Cancel anytime.
        </p>
      </div>

      {/* Feature comparison table */}
      <div className="mx-auto max-w-5xl px-4 pb-24">
        <h2 className="text-center text-2xl font-bold mb-10">Compare all features</h2>
        <div className="overflow-x-auto rounded-2xl border border-gray-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800 bg-gray-900/60">
                <th className="py-4 pl-6 pr-4 text-left font-medium text-gray-400 w-1/2">
                  Feature
                </th>
                {PLAN_ORDER.map(planId => (
                  <th
                    key={planId}
                    className={`py-4 px-4 text-center font-semibold ${
                      PLANS[planId].highlighted ? 'text-indigo-400' : 'text-gray-300'
                    }`}
                  >
                    {PLANS[planId].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FEATURE_ROWS.map((row, i) => (
                <tr
                  key={row.label}
                  className={`border-b border-gray-800/60 ${
                    i % 2 === 0 ? 'bg-transparent' : 'bg-gray-900/20'
                  }`}
                >
                  <td className="py-3.5 pl-6 pr-4 text-gray-300">{row.label}</td>
                  <td className="py-3.5 px-4 text-center"><FeatureCell value={row.free} /></td>
                  <td className="py-3.5 px-4 text-center"><FeatureCell value={row.premium} /></td>
                  <td className="py-3.5 px-4 text-center"><FeatureCell value={row.pro} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <FAQ />
    </div>
  )
}

function PlanCard({
  planId,
  interval,
  isCurrent,
  onSelect,
  onManage,
}: {
  planId: PlanId
  interval: 'monthly' | 'annual'
  isCurrent: boolean
  onSelect: () => void
  onManage?: () => void
}) {
  const plan = PLANS[planId]
  const price = interval === 'annual' ? plan.annualPrice : plan.monthlyPrice
  const annualNote = interval === 'annual' && price > 0
    ? `$${(price / 100).toFixed(0)}/mo — billed annually`
    : null

  return (
    <div
      className={`relative rounded-2xl p-6 flex flex-col ${
        plan.highlighted
          ? 'bg-indigo-600 ring-2 ring-indigo-400 shadow-2xl shadow-indigo-900/40'
          : 'bg-gray-900 ring-1 ring-gray-800'
      }`}
    >
      {plan.highlighted && (
        <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
          <span className="rounded-full bg-indigo-400 px-3 py-1 text-xs font-bold text-indigo-950 uppercase tracking-wide shadow">
            Most Popular
          </span>
        </div>
      )}

      <div className="mb-6">
        <h3 className="text-lg font-bold">{plan.name}</h3>
        <p className={`text-sm mt-1 ${plan.highlighted ? 'text-indigo-200' : 'text-gray-400'}`}>
          {plan.tagline}
        </p>
      </div>

      <div className="mb-6">
        <span className="text-4xl font-extrabold tracking-tight">{formatPrice(price)}</span>
        {annualNote && (
          <p className={`text-xs mt-1 ${plan.highlighted ? 'text-indigo-200' : 'text-gray-500'}`}>
            {annualNote}
          </p>
        )}
      </div>

      <ul className="mb-8 space-y-2 flex-1">
        {getPlanBullets(planId).map(bullet => (
          <li key={bullet} className="flex items-start gap-2 text-sm">
            <span className={`mt-0.5 ${plan.highlighted ? 'text-indigo-200' : 'text-green-400'}`}>
              ✓
            </span>
            <span className={plan.highlighted ? 'text-indigo-100' : 'text-gray-300'}>
              {bullet}
            </span>
          </li>
        ))}
      </ul>

      {isCurrent ? (
        <button
          onClick={onManage}
          className={`w-full rounded-xl py-3 text-sm font-semibold transition-all ${
            plan.highlighted
              ? 'bg-white/20 text-white hover:bg-white/30'
              : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
          }`}
        >
          Manage plan
        </button>
      ) : (
        <button
          onClick={onSelect}
          className={`w-full rounded-xl py-3 text-sm font-semibold transition-all ${
            plan.highlighted
              ? 'bg-white text-indigo-700 hover:bg-indigo-50 shadow-lg'
              : planId === 'free'
                ? 'bg-gray-800 text-white hover:bg-gray-700'
                : 'bg-indigo-600 text-white hover:bg-indigo-500'
          }`}
        >
          {plan.ctaLabel}
        </button>
      )}
    </div>
  )
}

function FeatureCell({ value }: { value: string | boolean }) {
  if (value === true) return <span className="text-green-400 text-base">✓</span>
  if (value === false) return <span className="text-gray-700 text-base">—</span>
  return <span className="text-gray-300 font-medium">{value}</span>
}

function getPlanBullets(planId: PlanId): string[] {
  const bullets: Record<PlanId, string[]> = {
    free: [
      '3 transforms per month',
      'Idea distillation',
      'Product strategy + user stories',
      'README summary output',
      'No credit card required',
    ],
    premium: [
      '20 transforms per month',
      'Technical architecture stage',
      'Sprint plan + task breakdown',
      'PRD export (.md)',
      'Sprint plan export (.md)',
      '14-day free trial',
    ],
    pro: [
      'Unlimited transforms',
      'Linear / Jira ticket export (.json)',
      'Architecture diagram (Mermaid)',
      'REST API access',
      '14-day free trial',
    ],
  }
  return bullets[planId]
}

const FAQ_ITEMS = [
  {
    q: 'Can I try paid features before paying?',
    a: 'Yes — all paid plans include a 14-day free trial. No credit card required to start.',
  },
  {
    q: 'What counts as a "transform"?',
    a: 'One transform = one idea run through the pipeline, from raw input to your output package (PRD, sprint plan, etc.).',
  },
  {
    q: 'What does the Free plan actually produce?',
    a: 'Free runs two pipeline stages: idea distillation (core proposition, problem, target user) and product strategy (user stories, success metrics, risks). You get a README summary. Upgrading to Premium adds the technical architecture and sprint plan stages, plus full exports.',
  },
  {
    q: 'What is the Linear / Jira export?',
    a: 'Pro plan generates a structured JSON file (linear-tickets.json) with Epics → Stories → Tasks including priorities, estimates, and parent IDs. Import it directly into Linear or Jira using their bulk-import tools.',
  },
  {
    q: 'What does the Mermaid architecture diagram include?',
    a: 'It shows system components, their relationships, and data flows as a Mermaid graph diagram — paste it directly into GitHub, Notion, or any Markdown renderer.',
  },
  {
    q: 'Can I cancel anytime?',
    a: "Yes. Cancel from the billing portal and you keep access until the end of your billing period. No fees.",
  },
  {
    q: 'What is REST API access?',
    a: 'Pro plan lets you generate an API key and call the pipeline programmatically (POST /api/transform). Useful for integrating into your own tools, CI pipelines, or Slack bots.',
  },
]

function FAQ() {
  const [open, setOpen] = useState<number | null>(null)

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24">
      <h2 className="text-center text-2xl font-bold mb-10">Frequently asked questions</h2>
      <div className="space-y-2">
        {FAQ_ITEMS.map((item, i) => (
          <div key={i} className="rounded-xl bg-gray-900 border border-gray-800 overflow-hidden">
            <button
              onClick={() => setOpen(open === i ? null : i)}
              className="w-full flex items-center justify-between px-6 py-4 text-left text-sm font-medium text-gray-200 hover:text-white transition-colors"
            >
              {item.q}
              <span className="ml-4 text-gray-500 text-lg leading-none">
                {open === i ? '−' : '+'}
              </span>
            </button>
            {open === i && (
              <div className="px-6 pb-4 text-sm text-gray-400 leading-relaxed">
                {item.a}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
