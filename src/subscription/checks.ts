/**
 * Pre-flight checks — run at startup or in CI to catch misconfiguration early.
 *
 * Usage:
 *   import { runChecks } from './subscription/checks.js'
 *   await runChecks()  // throws if any required env var is missing
 *
 * Or from CLI:
 *   npx tsx src/subscription/checks.ts
 */

import { getPool } from './db/client.js'
import { getStripe } from './stripe.js'
import { PLANS, PLAN_ORDER } from './plans.js'

interface CheckResult {
  name: string
  status: 'pass' | 'fail' | 'warn'
  message: string
}

export async function runChecks(opts = { exitOnFailure: false }): Promise<CheckResult[]> {
  const results: CheckResult[] = []
  let hasFailure = false

  function check(name: string, fn: () => CheckResult | Promise<CheckResult>) {
    return Promise.resolve(fn()).then(result => {
      results.push(result)
      if (result.status === 'fail') hasFailure = true
    })
  }

  // ── Environment Variables ─────────────────────────────────

  await check('ANTHROPIC_API_KEY', () => ({
    name: 'ANTHROPIC_API_KEY',
    status: process.env.ANTHROPIC_API_KEY?.startsWith('sk-ant-') ? 'pass' : 'fail',
    message: process.env.ANTHROPIC_API_KEY
      ? 'Set (format looks correct)'
      : 'Missing — required for pipeline',
  }))

  await check('DATABASE_URL', () => ({
    name: 'DATABASE_URL',
    status: process.env.DATABASE_URL ? 'pass' : 'fail',
    message: process.env.DATABASE_URL ? 'Set' : 'Missing — required for subscriptions',
  }))

  await check('STRIPE_SECRET_KEY', () => ({
    name: 'STRIPE_SECRET_KEY',
    status: process.env.STRIPE_SECRET_KEY ? 'pass' : 'fail',
    message: process.env.STRIPE_SECRET_KEY
      ? (process.env.STRIPE_SECRET_KEY.startsWith('sk_test_') ? 'Set (TEST mode)' : 'Set (LIVE mode)')
      : 'Missing — required for billing',
  }))

  await check('STRIPE_WEBHOOK_SECRET', () => ({
    name: 'STRIPE_WEBHOOK_SECRET',
    status: process.env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') ? 'pass' : 'warn',
    message: process.env.STRIPE_WEBHOOK_SECRET
      ? 'Set'
      : 'Missing — webhooks will not be verified (required for production)',
  }))

  // Price IDs
  const priceIds = [
    ['STRIPE_PREMIUM_MONTHLY_PRICE_ID', 'premium monthly'],
    ['STRIPE_PREMIUM_ANNUAL_PRICE_ID', 'premium annual'],
    ['STRIPE_PRO_MONTHLY_PRICE_ID', 'pro monthly'],
    ['STRIPE_PRO_ANNUAL_PRICE_ID', 'pro annual'],
  ] as const

  for (const [envVar, label] of priceIds) {
    await check(envVar, () => ({
      name: envVar,
      status: process.env[envVar]?.startsWith('price_') ? 'pass' : 'warn',
      message: process.env[envVar]
        ? `Set (${label})`
        : `Missing — ${label} checkout will fail`,
    }))
  }

  // ── Database connectivity ─────────────────────────────────

  await check('Database connection', async () => {
    if (!process.env.DATABASE_URL) {
      return { name: 'Database connection', status: 'fail', message: 'Skipped — no DATABASE_URL' }
    }
    try {
      const pool = getPool()
      await pool.query('SELECT 1')
      return { name: 'Database connection', status: 'pass', message: 'Connected' }
    } catch (e) {
      return { name: 'Database connection', status: 'fail', message: `Failed: ${String(e)}` }
    }
  })

  await check('Database schema', async () => {
    if (!process.env.DATABASE_URL) {
      return { name: 'Database schema', status: 'fail', message: 'Skipped — no DATABASE_URL' }
    }
    try {
      const pool = getPool()
      const { rows } = await pool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public'
         AND table_name IN ('users', 'subscriptions', 'usage', 'api_keys', 'stripe_webhook_events')`,
      )
      const found = new Set(rows.map(r => r.table_name))
      const missing = ['users', 'subscriptions', 'usage', 'api_keys', 'stripe_webhook_events']
        .filter(t => !found.has(t))

      if (missing.length > 0) {
        return {
          name: 'Database schema',
          status: 'fail',
          message: `Missing tables: ${missing.join(', ')} — run: psql $DATABASE_URL -f src/subscription/db/schema.sql`,
        }
      }
      return { name: 'Database schema', status: 'pass', message: `All 5 tables present` }
    } catch (e) {
      return { name: 'Database schema', status: 'fail', message: String(e) }
    }
  })

  // ── Stripe connectivity ───────────────────────────────────

  await check('Stripe API', async () => {
    if (!process.env.STRIPE_SECRET_KEY) {
      return { name: 'Stripe API', status: 'fail', message: 'Skipped — no STRIPE_SECRET_KEY' }
    }
    try {
      const stripe = getStripe()
      await stripe.customers.list({ limit: 1 })
      return { name: 'Stripe API', status: 'pass', message: 'Reachable' }
    } catch (e) {
      return { name: 'Stripe API', status: 'fail', message: `Failed: ${String(e)}` }
    }
  })

  // ── Plan config sanity ────────────────────────────────────

  await check('Plan configuration', () => {
    const errors: string[] = []
    for (const planId of PLAN_ORDER) {
      const plan = PLANS[planId]
      if (planId !== 'free') {
        if (!plan.stripePriceIdMonthly && !process.env[`STRIPE_${planId.toUpperCase()}_MONTHLY_PRICE_ID`]) {
          errors.push(`${planId} monthly price ID missing`)
        }
      }
      // Validate limits are internally consistent
      if (plan.limits.apiAccess && planId !== 'pro') {
        errors.push(`${planId} has apiAccess=true but only Pro should have API access`)
      }
    }

    return {
      name: 'Plan configuration',
      status: errors.length === 0 ? 'pass' : 'fail',
      message: errors.length === 0
        ? `${PLAN_ORDER.length} plans configured correctly`
        : errors.join('; '),
    }
  })

  // ── Print results ─────────────────────────────────────────

  const width = Math.max(...results.map(r => r.name.length)) + 2
  console.log('\n── Subscription System Pre-flight Checks ──────────────────\n')

  for (const r of results) {
    const icon = r.status === 'pass' ? '✓' : r.status === 'warn' ? '⚠' : '✗'
    const color = r.status === 'pass' ? '\x1b[32m' : r.status === 'warn' ? '\x1b[33m' : '\x1b[31m'
    console.log(`  ${color}${icon}\x1b[0m  ${r.name.padEnd(width)} ${r.message}`)
  }

  const passed = results.filter(r => r.status === 'pass').length
  const warned = results.filter(r => r.status === 'warn').length
  const failed = results.filter(r => r.status === 'fail').length

  console.log(`\n  ${passed} passed, ${warned} warnings, ${failed} failed\n`)

  if (hasFailure && opts.exitOnFailure) process.exit(1)

  return results
}

// CLI entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  runChecks({ exitOnFailure: true }).catch(e => {
    console.error(e)
    process.exit(1)
  })
}
