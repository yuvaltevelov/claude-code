/**
 * Minimal server example showing how to mount all subscription endpoints.
 * Replace with your actual framework (Next.js API routes, Hono, Express, Fastify).
 *
 * Next.js example:
 *   app/api/subscribe/route.ts     → POST handler calls createCheckoutHandler
 *   app/api/manage/route.ts        → POST handler calls createPortalHandler
 *   app/api/stripe/webhook/route.ts → POST with raw body calls handleStripeWebhook
 *   app/api/subscription/route.ts  → GET calls getSubscriptionHandler
 *   app/api/usage/route.ts         → GET calls getUsageHandler
 *   app/api/keys/route.ts          → POST calls createApiKeyHandler
 */

import http from 'http'
import {
  handleStripeWebhook,
  createCheckoutHandler,
  createPortalHandler,
  getSubscriptionHandler,
  getUsageHandler,
  createApiKeyHandler,
  authenticateApiKey,
  runChecks,
} from '../index.js'
import { runFounderToPipeline } from '../../founder-to-execution/pipeline.js'

// Run pre-flight checks on startup
await runChecks({ exitOnFailure: true })

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url!, `http://${req.headers.host}`)
  const pathname = url.pathname

  // CORS (configure properly for production)
  res.setHeader('Access-Control-Allow-Origin', process.env.APP_URL ?? '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  try {
    // ── Stripe webhook (must come before JSON body parsing) ──
    if (pathname === '/api/stripe/webhook' && req.method === 'POST') {
      const chunks: Buffer[] = []
      req.on('data', c => chunks.push(c))
      await new Promise<void>(r => req.on('end', r))
      const body = Buffer.concat(chunks)
      ;(req as any).body = body
      await handleStripeWebhook(req as any, res)
      return
    }

    // Parse JSON body for remaining routes
    const body = req.method !== 'GET' ? await parseBody(req) : null

    // ── Subscribe (start checkout) ───────────────────────────
    if (pathname === '/api/subscribe' && req.method === 'POST') {
      const result = await createCheckoutHandler(body)
      return json(res, result)
    }

    // ── Manage subscription (Stripe portal) ──────────────────
    if (pathname === '/api/manage' && req.method === 'POST') {
      const result = await createPortalHandler(body)
      return json(res, result)
    }

    // ── Get subscription status ───────────────────────────────
    if (pathname === '/api/subscription' && req.method === 'GET') {
      const email = url.searchParams.get('email')
      if (!email) return error(res, 400, 'email query param required')
      const result = await getSubscriptionHandler(email)
      return json(res, result)
    }

    // ── Usage ─────────────────────────────────────────────────
    if (pathname === '/api/usage' && req.method === 'GET') {
      const email = url.searchParams.get('email')
      if (!email) return error(res, 400, 'email query param required')
      const result = await getUsageHandler(email)
      return json(res, result)
    }

    // ── API keys (Pro only) ───────────────────────────────────
    if (pathname === '/api/keys' && req.method === 'POST') {
      const result = await createApiKeyHandler(body.email, body.name)
      return json(res, result)
    }

    // ── Pipeline (gated by subscription) ─────────────────────
    if (pathname === '/api/transform' && req.method === 'POST') {
      // Authenticate via API key (Pro users) or session email (web users)
      const apiAuth = await authenticateApiKey(req.headers.authorization)
      const userId = apiAuth?.userId ?? body.userId

      if (!userId) return error(res, 401, 'Authentication required')

      const result = await runFounderToPipeline(
        { rawIdea: body.rawIdea, context: body.context },
        { userId },
      )
      return json(res, result)
    }

    // ── Health check ──────────────────────────────────────────
    if (pathname === '/health') {
      return json(res, { ok: true, ts: new Date().toISOString() })
    }

    error(res, 404, 'Not found')
  } catch (e: any) {
    const status = e?.status ?? 500
    const message = e?.message ?? 'Internal server error'
    if (status === 500) console.error('[server] Unhandled error:', e)
    error(res, status, message)
  }
})

function json(res: http.ServerResponse, data: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(data))
}

function error(res: http.ServerResponse, status: number, message: string) {
  json(res, { error: message }, status)
}

async function parseBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', c => (data += c))
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

const PORT = process.env.PORT ?? 3000
server.listen(PORT, () => console.log(`Server listening on :${PORT}`))
