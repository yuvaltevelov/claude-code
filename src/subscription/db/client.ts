/**
 * Thin database client wrapper.
 * Uses pg (node-postgres) directly — no ORM overhead for this layer.
 * Swap the Pool constructor for any pg-compatible driver (Neon, Supabase, etc.)
 */

import { Pool, type PoolClient } from 'pg'
import type { User, Subscription, UsageRecord, UsageAction } from '../types.js'
import type { PlanId } from '../plans.js'

let pool: Pool | null = null

export function getPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL environment variable is required')
    pool = new Pool({ connectionString: url, max: 10 })
  }
  return pool
}

// ── Users ───────────────────────────────────────────────────

export async function findUserByEmail(email: string): Promise<User | null> {
  const { rows } = await getPool().query<User>(
    `SELECT id, email, stripe_customer_id as "stripeCustomerId", created_at as "createdAt"
     FROM users WHERE email = $1`,
    [email],
  )
  return rows[0] ?? null
}

export async function findUserByStripeCustomer(customerId: string): Promise<User | null> {
  const { rows } = await getPool().query<User>(
    `SELECT id, email, stripe_customer_id as "stripeCustomerId", created_at as "createdAt"
     FROM users WHERE stripe_customer_id = $1`,
    [customerId],
  )
  return rows[0] ?? null
}

export async function upsertUser(email: string, stripeCustomerId?: string): Promise<User> {
  const { rows } = await getPool().query<User>(
    `INSERT INTO users (email, stripe_customer_id)
     VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE
       SET stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, users.stripe_customer_id)
     RETURNING id, email, stripe_customer_id as "stripeCustomerId", created_at as "createdAt"`,
    [email, stripeCustomerId ?? null],
  )
  return rows[0]!
}

// ── Subscriptions ────────────────────────────────────────────

export async function getSubscription(userId: string): Promise<Subscription | null> {
  const { rows } = await getPool().query<Subscription>(
    `SELECT
       id, user_id as "userId",
       stripe_subscription_id as "stripeSubscriptionId",
       plan, status,
       current_period_start as "currentPeriodStart",
       current_period_end as "currentPeriodEnd",
       cancel_at_period_end as "cancelAtPeriodEnd",
       trial_end as "trialEnd",
       created_at as "createdAt", updated_at as "updatedAt"
     FROM subscriptions
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId],
  )
  return rows[0] ?? null
}

export async function upsertSubscription(
  userId: string,
  data: {
    stripeSubscriptionId?: string
    plan: PlanId
    status: Subscription['status']
    currentPeriodStart?: Date
    currentPeriodEnd?: Date
    cancelAtPeriodEnd?: boolean
    trialEnd?: Date | null
  },
): Promise<Subscription> {
  const { rows } = await getPool().query<Subscription>(
    `INSERT INTO subscriptions
       (user_id, stripe_subscription_id, plan, status,
        current_period_start, current_period_end,
        cancel_at_period_end, trial_end)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (stripe_subscription_id)
       WHERE stripe_subscription_id IS NOT NULL
     DO UPDATE SET
       plan = EXCLUDED.plan,
       status = EXCLUDED.status,
       current_period_start = EXCLUDED.current_period_start,
       current_period_end = EXCLUDED.current_period_end,
       cancel_at_period_end = EXCLUDED.cancel_at_period_end,
       trial_end = EXCLUDED.trial_end,
       updated_at = NOW()
     RETURNING
       id, user_id as "userId",
       stripe_subscription_id as "stripeSubscriptionId",
       plan, status,
       current_period_start as "currentPeriodStart",
       current_period_end as "currentPeriodEnd",
       cancel_at_period_end as "cancelAtPeriodEnd",
       trial_end as "trialEnd",
       created_at as "createdAt", updated_at as "updatedAt"`,
    [
      userId,
      data.stripeSubscriptionId ?? null,
      data.plan,
      data.status,
      data.currentPeriodStart ?? null,
      data.currentPeriodEnd ?? null,
      data.cancelAtPeriodEnd ?? false,
      data.trialEnd ?? null,
    ],
  )
  return rows[0]!
}

export async function cancelSubscription(stripeSubscriptionId: string): Promise<void> {
  await getPool().query(
    `UPDATE subscriptions
     SET status = 'cancelled', updated_at = NOW()
     WHERE stripe_subscription_id = $1`,
    [stripeSubscriptionId],
  )
}

// ── Usage ────────────────────────────────────────────────────

export function currentBillingPeriod(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export async function incrementUsage(
  userId: string,
  action: UsageAction,
  amount = 1,
): Promise<UsageRecord> {
  const period = currentBillingPeriod()
  const { rows } = await getPool().query<UsageRecord>(
    `INSERT INTO usage (user_id, action, billing_period, count)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, action, billing_period)
     DO UPDATE SET count = usage.count + EXCLUDED.count
     RETURNING user_id as "userId", action, billing_period as "billingPeriod", count`,
    [userId, action, period, amount],
  )
  return rows[0]!
}

export async function getUsage(
  userId: string,
  period?: string,
): Promise<UsageRecord[]> {
  const p = period ?? currentBillingPeriod()
  const { rows } = await getPool().query<UsageRecord>(
    `SELECT user_id as "userId", action, billing_period as "billingPeriod", count
     FROM usage
     WHERE user_id = $1 AND billing_period = $2`,
    [userId, p],
  )
  return rows
}

// ── Webhook idempotency ──────────────────────────────────────

export async function markEventProcessed(
  eventId: string,
  type: string,
  error?: string,
): Promise<boolean> {
  // Returns false if the event was already processed (idempotency)
  try {
    await getPool().query(
      `INSERT INTO stripe_webhook_events (id, type, error)
       VALUES ($1, $2, $3)`,
      [eventId, type, error ?? null],
    )
    return true
  } catch {
    return false
  }
}

// ── API Keys ─────────────────────────────────────────────────

export async function createApiKey(
  userId: string,
  name: string,
  keyHash: string,
  keyPrefix: string,
): Promise<void> {
  await getPool().query(
    `INSERT INTO api_keys (user_id, key_hash, key_prefix, name)
     VALUES ($1, $2, $3, $4)`,
    [userId, keyHash, keyPrefix, name],
  )
}

export async function findApiKey(
  keyHash: string,
): Promise<{ userId: string; keyPrefix: string } | null> {
  const { rows } = await getPool().query<{ userId: string; keyPrefix: string }>(
    `UPDATE api_keys
     SET last_used = NOW()
     WHERE key_hash = $1 AND revoked_at IS NULL
     RETURNING user_id as "userId", key_prefix as "keyPrefix"`,
    [keyHash],
  )
  return rows[0] ?? null
}

// Convenience: run multiple ops in a single transaction
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }
}
