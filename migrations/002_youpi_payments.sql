-- ============================================================================
-- SCARVEX EDU AI — YOUPI PG V2 Payment Orders, Webhook Idempotency & Plans
-- PostgreSQL Migration 002 (mirrors runtime atomic store in .data/youpi/)
-- ============================================================================

CREATE TABLE IF NOT EXISTS youpi_payment_orders (
  order_id            VARCHAR(64)  PRIMARY KEY,
  payment_id          VARCHAR(128) UNIQUE,
  user_id             VARCHAR(128) NOT NULL,
  user_email          VARCHAR(255) NOT NULL DEFAULT '',
  plan_id             VARCHAR(64)  NOT NULL,
  plan_name           VARCHAR(120) NOT NULL,
  duration_days       INTEGER      NOT NULL CHECK (duration_days > 0),
  amount_rupees       NUMERIC(12,2) NOT NULL CHECK (amount_rupees > 0),
  amount_paise        BIGINT       NOT NULL CHECK (amount_paise > 0),
  currency            VARCHAR(8)   NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  method              VARCHAR(32)  NOT NULL DEFAULT 'UPI',
  status              VARCHAR(40)  NOT NULL DEFAULT 'INITIATED',
  settlement_state    VARCHAR(40)  NOT NULL DEFAULT 'NOT_APPLICABLE',
  verification_level  INTEGER      NOT NULL DEFAULT 0,
  verification_tag    VARCHAR(64)  NOT NULL DEFAULT 'UNVERIFIED',
  utr                 VARCHAR(64)  NOT NULL DEFAULT '',
  checkout_url        TEXT         NOT NULL DEFAULT '',
  return_url          TEXT         NOT NULL DEFAULT '',
  idempotency_key     VARCHAR(128) NOT NULL UNIQUE,
  subscription_active BOOLEAN      NOT NULL DEFAULT FALSE,
  gateway_verified_at TIMESTAMPTZ,
  reconciled_by       VARCHAR(128),
  reconciliation_note TEXT         NOT NULL DEFAULT '',
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_youpi_orders_user_created
  ON youpi_payment_orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_youpi_orders_status
  ON youpi_payment_orders (status, settlement_state);

-- Deduplication ledger for signed webhooks (idempotency via X-Gateway-Delivery-Id)
CREATE TABLE IF NOT EXISTS youpi_webhook_events (
  delivery_id         VARCHAR(128) PRIMARY KEY,
  event_type          VARCHAR(40)  NOT NULL,
  payment_id          VARCHAR(128) NOT NULL,
  order_id            VARCHAR(64)  NOT NULL,
  amount_paise        BIGINT       NOT NULL,
  currency            VARCHAR(8)   NOT NULL,
  method              VARCHAR(32)  NOT NULL,
  settlement_state    VARCHAR(40)  NOT NULL,
  utr                 VARCHAR(64)  NOT NULL DEFAULT '',
  signature_valid     BOOLEAN      NOT NULL,
  gateway_timestamp   BIGINT,
  action_taken        VARCHAR(80)  NOT NULL,
  received_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_youpi_webhook_order
  ON youpi_webhook_events (order_id, received_at DESC);

-- Authoritative user subscriptions (ONLY written after verified RECONCILED settlement)
CREATE TABLE IF NOT EXISTS youpi_subscriptions (
  user_id             VARCHAR(128) PRIMARY KEY,
  plan_id             VARCHAR(64)  NOT NULL,
  plan_name           VARCHAR(120) NOT NULL,
  status              VARCHAR(32)  NOT NULL DEFAULT 'active',
  last_order_id       VARCHAR(64)  NOT NULL REFERENCES youpi_payment_orders(order_id),
  last_payment_id     VARCHAR(128) NOT NULL,
  last_utr            VARCHAR(64)  NOT NULL DEFAULT '',
  starts_at           TIMESTAMPTZ  NOT NULL,
  expires_at          TIMESTAMPTZ  NOT NULL,
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
