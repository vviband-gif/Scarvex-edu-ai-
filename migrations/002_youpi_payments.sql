-- YouPI-PG V2 Payment Orders, Webhook Deliveries, and Subscriptions Schema
-- Matches SCARVEX EDU AI serverYoupi.ts contract (PostgreSQL compatible)

CREATE TABLE IF NOT EXISTS youpi_payment_orders (
  order_id           TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL,
  user_email         TEXT NOT NULL DEFAULT '',
  plan_id            TEXT NOT NULL CHECK (plan_id IN ('scholar_monthly', 'pro_yearly', 'campus_pack')),
  plan_name          TEXT NOT NULL,
  amount_rupees      TEXT NOT NULL,
  amount_paise       BIGINT NOT NULL CHECK (amount_paise > 0),
  currency           TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  duration_days      INTEGER NOT NULL CHECK (duration_days > 0),
  status             TEXT NOT NULL CHECK (status IN (
                       'CREATED',
                       'PENDING',
                       'PROCESSING',
                       'OBSERVED_SUCCESS',
                       'MANUAL_REVIEW',
                       'HOLD_MISMATCH',
                       'RECONCILED',
                       'FAILED',
                       'EXPIRED',
                       'CANCELLED',
                       'COD_NOT_ACCEPTED'
                     )),
  payment_id         TEXT UNIQUE,
  checkout_url       TEXT,
  method             TEXT,
  utr                TEXT,
  gateway_status     TEXT,
  settlement_state   TEXT,
  idempotency_key    TEXT NOT NULL UNIQUE,
  hold_reason        TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reconciled_at      TIMESTAMPTZ,
  last_checked_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_youpi_orders_user_created
  ON youpi_payment_orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_youpi_orders_status
  ON youpi_payment_orders (status);

CREATE TABLE IF NOT EXISTS youpi_webhook_deliveries (
  delivery_id        TEXT PRIMARY KEY,
  event              TEXT NOT NULL,
  order_id           TEXT REFERENCES youpi_payment_orders(order_id) ON DELETE SET NULL,
  payment_id         TEXT,
  outcome            TEXT NOT NULL,
  received_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS youpi_subscriptions (
  user_id            TEXT PRIMARY KEY,
  user_email         TEXT NOT NULL DEFAULT '',
  plan_id            TEXT NOT NULL CHECK (plan_id IN ('scholar_monthly', 'pro_yearly', 'campus_pack')),
  plan_name          TEXT NOT NULL,
  status             TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED')),
  order_id           TEXT NOT NULL REFERENCES youpi_payment_orders(order_id),
  payment_id         TEXT NOT NULL,
  amount_paise       BIGINT NOT NULL CHECK (amount_paise > 0),
  currency           TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  activated_at       TIMESTAMPTZ NOT NULL,
  expires_at         TIMESTAMPTZ NOT NULL,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
