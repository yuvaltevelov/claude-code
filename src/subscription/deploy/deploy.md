# Deployment Guide

## Recommended Stack

| Layer | Service | Why |
|-------|---------|-----|
| Frontend + API | **Vercel** | Zero-config deploys, edge functions, env management |
| Database | **Neon** (PostgreSQL) | Serverless Postgres, free tier, instant branching |
| Payments | **Stripe** | Subscription billing, portal, webhooks |
| Auth | **Clerk** or **NextAuth** | Email/Google login, session management |
| Monitoring | **Sentry** | Error tracking |
| Email | **Resend** | Transactional email (receipts, trial expiry) |

---

## Step 1: Database

### Neon (recommended — free tier works for launch)

```bash
# Install Neon CLI
npm install -g neonctl

# Create project
neonctl projects create --name founder-to-execution

# Get connection string
neonctl connection-string --project-name founder-to-execution

# Run schema
psql $DATABASE_URL -f src/subscription/db/schema.sql
```

### Supabase alternative

```bash
# Create project at supabase.com, then:
psql $SUPABASE_URL -f src/subscription/db/schema.sql
```

---

## Step 2: Stripe Setup

### Create products and prices

```bash
# Install Stripe CLI
brew install stripe/stripe-cli/stripe

# Login
stripe login

# Create products
stripe products create --name "Founder-to-Execution Premium" --description "20 transforms/month, full pipeline, PRD+Sprint exports"
stripe products create --name "Founder-to-Execution Pro" --description "Unlimited transforms, API access, team seats, Linear import"

# Create prices (copy the product IDs from output above)
# Premium monthly
stripe prices create \
  --product prod_XXX \
  --unit-amount 2900 \
  --currency usd \
  --recurring[interval]=month

# Premium annual (billed as $228/year = $19/month)
stripe prices create \
  --product prod_XXX \
  --unit-amount 22800 \
  --currency usd \
  --recurring[interval]=year

# Pro monthly
stripe prices create \
  --product prod_YYY \
  --unit-amount 9900 \
  --currency usd \
  --recurring[interval]=month

# Pro annual ($948/year = $79/month)
stripe prices create \
  --product prod_YYY \
  --unit-amount 94800 \
  --currency usd \
  --recurring[interval]=year
```

### Configure webhook

```bash
# Development (live-forwards to localhost)
stripe listen --forward-to localhost:3000/api/stripe/webhook --print-secret
# Copy the whsec_... value → STRIPE_WEBHOOK_SECRET

# Production: add at dashboard.stripe.com/webhooks
# Endpoint URL: https://your-app.com/api/stripe/webhook
# Events to listen:
#   checkout.session.completed
#   customer.subscription.created
#   customer.subscription.updated
#   customer.subscription.deleted
#   invoice.payment_succeeded
#   invoice.payment_failed
#   customer.subscription.trial_will_end
```

### Enable Customer Portal

```bash
# At: dashboard.stripe.com/settings/billing/portal
# Enable: Cancel subscription, Update payment method, View invoices
# Set return URL: https://your-app.com/dashboard
```

---

## Step 3: Environment Variables

```bash
# Copy and fill in
cp src/subscription/deploy/env.example .env.local

# Required before deploy:
# DATABASE_URL
# ANTHROPIC_API_KEY
# STRIPE_SECRET_KEY
# STRIPE_PUBLISHABLE_KEY
# STRIPE_WEBHOOK_SECRET
# STRIPE_PREMIUM_MONTHLY_PRICE_ID
# STRIPE_PREMIUM_ANNUAL_PRICE_ID
# STRIPE_PRO_MONTHLY_PRICE_ID
# STRIPE_PRO_ANNUAL_PRICE_ID
```

---

## Step 4: Vercel Deploy

```bash
# Install Vercel CLI
npm install -g vercel

# Deploy
vercel

# Add environment variables (or set at vercel.com/dashboard)
vercel env add DATABASE_URL production
vercel env add ANTHROPIC_API_KEY production
vercel env add STRIPE_SECRET_KEY production
vercel env add STRIPE_WEBHOOK_SECRET production
# ... etc

# Deploy to production
vercel --prod
```

---

## Step 5: Verify Checklist

```bash
# 1. Database reachable
psql $DATABASE_URL -c "SELECT COUNT(*) FROM users;"

# 2. Stripe webhook receiving events
stripe trigger checkout.session.completed
# → Check server logs for: [webhook] checkout.session.completed processed

# 3. Pricing page loads
curl https://your-app.com/pricing

# 4. Checkout flow works (use Stripe test card 4242 4242 4242 4242)
# → Complete checkout → verify subscription created in DB:
psql $DATABASE_URL -c "SELECT u.email, s.plan, s.status FROM subscriptions s JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 5;"

# 5. Feature gate blocks correctly
# → Log in as free user → try to export as Linear tickets → should show upgrade prompt

# 6. Usage tracking increments
# → Run a transform as free user → check:
psql $DATABASE_URL -c "SELECT * FROM usage WHERE billing_period = '$(date +%Y-%m)';"

# 7. Cancel via portal works
# → Click "Manage plan" → cancel → verify cancel_at_period_end = true in DB
```

---

## Step 6: Monitoring

```bash
# Sentry (optional but recommended for production)
npm install @sentry/nextjs

# Sentry init in next.config.js or equivalent
# Set SENTRY_DSN environment variable

# Key alerts to set up in Stripe Dashboard:
# - Payment failed (→ email user to update card)
# - Trial ending in 3 days (→ conversion nudge email)
# - Subscription cancelled (→ offboarding / win-back flow)
```

---

## Ongoing Operations

### See live revenue
```bash
stripe customers list --limit 10
stripe subscriptions list --status active --limit 20
```

### Apply database migrations
```bash
# Always test on a branch DB first (Neon branching)
neonctl branches create --name migration-test
psql $MIGRATION_TEST_URL -f migrations/0002_add_feature.sql
# Verify, then run on main
psql $DATABASE_URL -f migrations/0002_add_feature.sql
```

### Refund a customer
```bash
stripe refunds create --payment-intent pi_XXX
```
