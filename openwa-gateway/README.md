# SCARVEX Universal Messaging Gateway — OpenWA v0.42.0 Deployment Guide

Primary WhatsApp engine: **[rmyndharis/OpenWA](https://github.com/rmyndharis/OpenWA)** (release **`v0.42.0`**).

## Architecture

```text
SCARVEX LABS (https://scarvexlabs.ai.studio/)
        │
SCARVEX EDU AI (https://scarvexeduai.ai.studio/)
        │
SCARVEX Messaging Dashboard (Admin-only UI / RBAC)
        │
Secure SCARVEX Backend (/api/v1/messaging/*)
  • Firebase ID Token verification & RBAC (admin / operator / viewer)
  • Session-scoped permissions & strict schema validation
  • Per-IP rate limiting & mandatory consent / STOP opt-out gate
  • Constant-time HMAC-SHA256 webhook verification (X-OpenWA-Signature)
  • Separate provider-independent SMS adapter slot (unconfigured)
        │
OpenWA API Gateway (v0.42.0 — NestJS + React dashboard)
  • PostgreSQL 16 (persistent messages, keys, audit state)
  • Optional Redis 7 (queue / cache profile)
  • Persistent /app/data volume (WhatsApp linked-device auth)
        │
WhatsApp
```

## SMS vs WhatsApp Clarification
OpenWA sends and receives **WhatsApp messages only**—not carrier SMS. Messages are never labeled SMS. A separate `UnconfiguredSmsAdapter` slot is preserved in `serverMessagingProvider.ts` for plugging in a real carrier SMS provider later.

## Missing External Hosting Requirements
Google AI Studio is the development environment and **not** a persistent Docker host for WhatsApp sessions:
- **Required host:** Linux VPS (e.g., Hetzner, DigitalOcean, AWS EC2, or GCP Compute Engine) with **2+ vCPU, 4+ GB RAM**, Docker Engine, and Docker Compose v2.
- **Persistent storage:** Named Docker volumes (`openwa-postgres-data`, `openwa-sessions-data`, optional `openwa-redis-data`).
- **Domain + HTTPS:** DNS A-record pointing to the VPS (e.g., `wa-gateway.yourdomain.com`) with ports `80`/`443` for Caddy TLS termination (or Cloudflare Tunnel). Keep port `2785` bound to `127.0.0.1` only.

## Quick Setup (External VPS)

1. Copy `openwa-gateway/` to your Linux VPS and optionally clone upstream `v0.42.0` source for inspection or local builds:
   ```bash
   chmod +x scripts/*.sh
   ./scripts/bootstrap-openwa.sh
   ```
2. Configure environment secrets:
   ```bash
   cp .env.example .env
   # Set strong DATABASE_PASSWORD, OPENWA_DOMAIN, OPENWA_WEBHOOK_SECRET (openssl rand -hex 32)
   ```
3. Launch OpenWA + PostgreSQL (+ optional Redis and Caddy TLS):
   ```bash
   docker compose --profile redis --profile tls up -d
   ```
4. Retrieve the initial auto-generated admin API key from `/app/data/.api-key` (or container logs) and **immediately** create least-privilege scoped keys for SCARVEX:
   - Put `OPENWA_API_URL`, `OPENWA_API_KEY`, `OPENWA_WEBHOOK_SECRET`, and `OPENWA_DEFAULT_SESSION` in SCARVEX **server-side** environment secrets (never `VITE_*`).
5. Register the SCARVEX webhook receiver on each session (via dashboard or API):
   - URL: `https://<your-scarvex-backend>/api/v1/messaging/webhooks/openwa`
   - Secret: exact match of `OPENWA_WEBHOOK_SECRET`
   - Events: `message.received`, `message.ack`, `message.failed`, `session.status`, `session.qr`, `session.connected`, `session.disconnected`

## Backups & Recovery
- Run nightly via cron: `./scripts/backup.sh` (stores gzipped `pg_dump` + `/app/data` tarball, retains latest 14).
- Restore: `./scripts/restore.sh ./backups/<db>.sql.gz ./backups/<sessions>.tar.gz`.

## Live Testing Checklist (With Consenting Test Accounts)
- [ ] `GET /api/v1/messaging/health` returns `connected: true`
- [ ] Create test session (`POST /api/v1/messaging/sessions`) and start it
- [ ] Fetch admin-only QR (`GET /api/v1/messaging/sessions/{id}/qr`) and pair consenting test phone
- [ ] Verify HMAC webhook delivery (`session.status`, `message.received`, `message.ack`)
- [ ] Send consenting outbound WhatsApp message and verify delivery status transitions (`sent` → `delivered` → `read`)
- [ ] Send `STOP` from consenting test phone and confirm automatic opt-out suppression blocks subsequent sends
- [ ] Verify non-admin/operator accounts receive `403` on QR, API key, webhook, and log endpoints
