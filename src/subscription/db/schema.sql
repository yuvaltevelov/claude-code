-- Subscription system schema
-- Compatible with PostgreSQL 14+
-- Run migrations in order

-- ────────────────────────────────────────────────────────────
-- Users
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email             TEXT UNIQUE NOT NULL,
  stripe_customer_id TEXT UNIQUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_stripe_customer_id ON users(stripe_customer_id)
  WHERE stripe_customer_id IS NOT NULL;

-- ────────────────────────────────────────────────────────────
-- Subscriptions
-- ────────────────────────────────────────────────────────────
CREATE TYPE subscription_status AS ENUM (
  'active', 'trialing', 'past_due', 'cancelled', 'incomplete', 'paused'
);

CREATE TYPE plan_id AS ENUM ('free', 'premium', 'pro');

CREATE TABLE IF NOT EXISTS subscriptions (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_subscription_id   TEXT UNIQUE,
  plan                     plan_id NOT NULL DEFAULT 'free',
  status                   subscription_status NOT NULL DEFAULT 'active',
  current_period_start     TIMESTAMPTZ,
  current_period_end       TIMESTAMPTZ,
  cancel_at_period_end     BOOLEAN NOT NULL DEFAULT FALSE,
  trial_end                TIMESTAMPTZ,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_id ON subscriptions(stripe_subscription_id)
  WHERE stripe_subscription_id IS NOT NULL;

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER subscriptions_updated_at
  BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ────────────────────────────────────────────────────────────
-- Usage Tracking
-- ────────────────────────────────────────────────────────────
CREATE TYPE usage_action AS ENUM ('transform', 'export', 'api_call');

CREATE TABLE IF NOT EXISTS usage (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action         usage_action NOT NULL,
  billing_period TEXT NOT NULL,  -- 'YYYY-MM'
  count          INTEGER NOT NULL DEFAULT 1,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- One row per user+action+period, increment count
  UNIQUE (user_id, action, billing_period)
);

CREATE INDEX IF NOT EXISTS idx_usage_user_period ON usage(user_id, billing_period);

-- ────────────────────────────────────────────────────────────
-- Webhook Events Log (idempotency)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  id           TEXT PRIMARY KEY,  -- Stripe event ID (evt_...)
  type         TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  error        TEXT
);

-- ────────────────────────────────────────────────────────────
-- API Keys (Pro plan)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS api_keys (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash    TEXT UNIQUE NOT NULL,  -- SHA-256 of the key, never store plaintext
  key_prefix  TEXT NOT NULL,         -- first 8 chars for display (e.g. "f2e-xxxx")
  name        TEXT NOT NULL,
  last_used   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at  TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash) WHERE revoked_at IS NULL;

-- ────────────────────────────────────────────────────────────
-- Team Members (Pro plan — up to 5 seats)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS team_members (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_email TEXT NOT NULL,
  member_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  invited_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at  TIMESTAMPTZ,
  UNIQUE (owner_id, member_email)
);

-- ────────────────────────────────────────────────────────────
-- Helper views
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW active_subscriptions AS
SELECT
  u.id AS user_id,
  u.email,
  s.plan,
  s.status,
  s.current_period_end,
  s.cancel_at_period_end,
  s.trial_end
FROM users u
JOIN subscriptions s ON s.user_id = u.id
WHERE s.status IN ('active', 'trialing');
