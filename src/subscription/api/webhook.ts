/**
 * Stripe webhook handler.
 * Mount at POST /api/stripe/webhook in your server (Express/Hono/Fastify).
 * Requires raw body (before JSON parsing) for signature verification.
 *
 * Example (Express):
 *   app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook)
 */

import type { IncomingMessage, ServerResponse } from 'http'
import {
  constructWebhookEvent,
  mapStripeStatus,
  stripePlanFromPriceId,
} from '../stripe.js'
import {
  findUserByStripeCustomer,
  upsertSubscription,
  cancelSubscription,
  markEventProcessed,
  upsertUser,
} from '../db/client.js'
import type { StripeWebhookEventType } from '../types.js'
import type Stripe from 'stripe'

export async function handleStripeWebhook(
  req: IncomingMessage & { body?: Buffer },
  res: ServerResponse,
): Promise<void> {
  const sig = req.headers['stripe-signature'] as string
  const rawBody = req.body ?? (await readBody(req))

  let event: Stripe.Event
  try {
    event = constructWebhookEvent(rawBody, sig)
  } catch (e) {
    res.writeHead(400)
    res.end(`Webhook signature verification failed: ${String(e)}`)
    return
  }

  // Idempotency check — skip duplicate deliveries
  const isNew = await markEventProcessed(event.id, event.type)
  if (!isNew) {
    res.writeHead(200)
    res.end(JSON.stringify({ received: true, skipped: true }))
    return
  }

  try {
    await dispatchEvent(event)
    res.writeHead(200)
    res.end(JSON.stringify({ received: true }))
  } catch (err) {
    // Log but return 200 — returning 4xx/5xx causes Stripe to retry
    console.error(`[webhook] Error processing ${event.type}:`, err)
    await markEventProcessed(event.id, event.type, String(err))
    res.writeHead(200)
    res.end(JSON.stringify({ received: true, error: String(err) }))
  }
}

async function dispatchEvent(event: Stripe.Event): Promise<void> {
  const type = event.type as StripeWebhookEventType

  switch (type) {
    case 'checkout.session.completed':
      await handleCheckoutComplete(event.data.object as Stripe.Checkout.Session)
      break

    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      await handleSubscriptionUpsert(event.data.object as Stripe.Subscription)
      break

    case 'customer.subscription.deleted':
      await handleSubscriptionDeleted(event.data.object as Stripe.Subscription)
      break

    case 'invoice.payment_failed':
      await handlePaymentFailed(event.data.object as Stripe.Invoice)
      break

    case 'invoice.payment_succeeded':
      // Reset usage on renewal — period start changes on the subscription
      await handleSubscriptionUpsert(
        (event.data.object as Stripe.Invoice).subscription as string | Stripe.Subscription,
      )
      break

    default:
      // Unhandled event — safe to ignore
      break
  }
}

async function handleCheckoutComplete(session: Stripe.Checkout.Session): Promise<void> {
  if (session.mode !== 'subscription') return

  const email = session.customer_email ?? session.metadata?.userEmail
  const customerId = session.customer as string

  if (!email) throw new Error('No email on checkout session')

  // Ensure user exists and has their Stripe customer ID
  await upsertUser(email, customerId)
}

async function handleSubscriptionUpsert(
  subOrId: Stripe.Subscription | string,
): Promise<void> {
  // Accept either a full subscription object or just an ID (from invoice event)
  let sub: Stripe.Subscription
  if (typeof subOrId === 'string') {
    const { getStripe } = await import('../stripe.js')
    sub = await getStripe().subscriptions.retrieve(subOrId)
  } else {
    sub = subOrId
  }

  const customerId = sub.customer as string
  const user = await findUserByStripeCustomer(customerId)
  if (!user) throw new Error(`No user found for customer ${customerId}`)

  const priceId = sub.items.data[0]?.price.id
  const planId = priceId ? stripePlanFromPriceId(priceId) : null
  if (!planId) throw new Error(`Unknown price ID: ${priceId}`)

  await upsertSubscription(user.id, {
    stripeSubscriptionId: sub.id,
    plan: planId,
    status: mapStripeStatus(sub.status),
    currentPeriodStart: new Date(sub.current_period_start * 1000),
    currentPeriodEnd: new Date(sub.current_period_end * 1000),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000) : null,
  })
}

async function handleSubscriptionDeleted(sub: Stripe.Subscription): Promise<void> {
  await cancelSubscription(sub.id)
}

async function handlePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
  const subId = invoice.subscription as string
  if (!subId) return

  const { getStripe } = await import('../stripe.js')
  const sub = await getStripe().subscriptions.retrieve(subId)
  await handleSubscriptionUpsert(sub)
  // status will be 'past_due' — the gate will block transforms until resolved
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}
