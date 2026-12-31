-- SCARVEX LABS / SCARVEX EDU AI — Admin & Security Command Panel Schema (PostgreSQL)
-- Run against a dedicated production PostgreSQL database before deploying SQL mode.
-- All timestamps are stored in UTC (TIMESTAMPTZ). Never store plaintext passwords, TOTP secrets unencrypted, or raw session tokens.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users & Role Assignments
CREATE TABLE IF NOT EXISTS users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_uid      TEXT UNIQUE,
  email             TEXT NOT NULL UNIQUE,
  display_name      TEXT NOT NULL DEFAULT '',
  role              TEXT NOT NULL CHECK (role IN ('STUDENT', 'TEACHER', 'ADMIN')),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'banned')),
  password_hash     TEXT,                  -- scrypt formatted hash (salt:derivedKey)
  totp_secret_enc   TEXT,                  -- encrypted RFC 6238 secret (AES-256-GCM recommended at rest)
  totp_enabled      BOOLEAN NOT NULL DEFAULT FALSE,
  recovery_hashes   JSONB NOT NULL DEFAULT '[]'::jsonb,
  failed_logins     INTEGER NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
  locked_until      TIMESTAMPTZ,
  last_login_at     TIMESTAMPTZ,
  last_seen_at      TIMESTAMPTZ,
  moderation_note   TEXT NOT NULL DEFAULT '',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role_status ON users (role, status);
CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users (last_seen_at DESC);

-- 2. Short-lived Admin Sessions (stores ONLY SHA-256 token hash, never raw cookie value)
CREATE TABLE IF NOT EXISTS admin_sessions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash        TEXT NOT NULL UNIQUE,
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token_hash   TEXT NOT NULL,
  mfa_verified      BOOLEAN NOT NULL DEFAULT FALSE,
  ip_address        INET,
  user_agent        TEXT NOT NULL DEFAULT '',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_activity_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_user ON admin_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions (expires_at);

-- 3. Immutable Append-Only Audit Logs with Hash Chain
CREATE TABLE IF NOT EXISTS audit_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  admin_id          TEXT NOT NULL,         -- user UUID/email or 'anonymous' for failed logins
  admin_email       TEXT NOT NULL DEFAULT '',
  ip_address        TEXT NOT NULL DEFAULT 'unknown',
  action            TEXT NOT NULL,
  target_resource   TEXT NOT NULL DEFAULT '',
  outcome           TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'failed')),
  details           JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash         TEXT NOT NULL,
  entry_hash        TEXT NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_occurred ON audit_logs (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_admin ON audit_logs (admin_id);

-- Enforce append-only immutability at the database engine level
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is immutable and append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- 4. Security Events (WAF / Rate-Limit / Probe Telemetry)
CREATE TABLE IF NOT EXISTS security_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address        TEXT NOT NULL,
  method            TEXT NOT NULL,
  path              TEXT NOT NULL,
  threat_category   TEXT NOT NULL CHECK (threat_category IN (
    'env_files',
    'wordpress_cms',
    'shells_backdoors',
    'git_ci',
    'debug_server_info',
    'backups_config',
    'cloud_ssh_creds',
    'admin_routes',
    'encoded_traversal',
    'other_suspicious',
    'blocked_ip',
    'rate_limit',
    'failed_admin_login'
  )),
  severity          TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  action_taken      TEXT NOT NULL CHECK (action_taken IN ('monitored', 'rate_limited', 'blocked')),
  status_code       INTEGER NOT NULL,
  user_agent        TEXT NOT NULL DEFAULT '',
  headers_sanitized JSONB NOT NULL DEFAULT '{}'::jsonb,
  matched_pattern   TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_security_events_occurred ON security_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_ip ON security_events (ip_address, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_category ON security_events (threat_category, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_severity ON security_events (severity);

-- 5. Blocked IPs List
CREATE TABLE IF NOT EXISTS blocked_ips (
  ip_address        TEXT PRIMARY KEY,
  reason            TEXT NOT NULL,
  blocked_by        TEXT NOT NULL,
  blocked_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_blocked_ips_expires ON blocked_ips (expires_at);
