# SCARVEX EDU AI — Production Readiness & Scaling Guide

## 1. Uptime Alerts (Free Monitors)
Point an external monitor at the live health endpoints:
- `GET https://<your-domain>/api/health` (JSON subsystem readiness)
- `GET https://<your-domain>/healthz` (lightweight liveness probe)

Recommended free setup:
1. **UptimeRobot** (50 monitors free, 5-min interval) or **Better Stack** (free tier with incident status page).
2. Alert condition: non-`200` HTTP status or response time > `3000 ms` for 2 consecutive checks.
3. Send alerts to Email + Slack/Discord/Telegram.

## 2. Quick Load-Testing Plan
Run against a staging URL (never flood third-party APIs or AI endpoints unnecessarily):

```bash
# 1. Core Web Vitals & Accessibility audit (Chrome Lighthouse CLI)
npx lighthouse https://scarvexeduai.ai.studio/ --view

# 2. HTTP throughput test on health endpoint (autocannon)
npx autocannon -c 25 -d 15 https://<your-domain>/api/health

# 3. Cached CC0 catalog benchmark
npx autocannon -c 10 -d 15 "https://<your-domain>/api/lab/cc0/polyhaven/models?limit=12"
```

## 3. Autoscaling Strategy (Google Cloud Run / Hosting)
- **Min instances:** `1` during peak student hours to eliminate cold starts (`0` in staging).
- **Max instances:** start at `10`, scale up based on CPU (`60%`) and request concurrency (`80` concurrent HTTP requests per instance).
- **Graceful shutdown:** Express handles `SIGTERM`/`SIGINT`, clears retry queue timers (`stopJobQueueTimers()`), and closes keep-alive connections cleanly before the 10-second Cloud Run termination grace period.
- **Session state:** Authentication uses stateless Firebase ID tokens (`Authorization: Bearer`), so HTTP traffic scales horizontally with zero sticky-session requirement.

## 4. Database Replication, Partitioning & Migrations
- **Firestore (current DB):** Use a multi-region location (e.g., `nam5` or `eur3`) for automatic HA replication.
- **High-volume partitioning:** Keep large time-series/audit collections (`compliance_incidents`, activity logs) split by period (e.g., `logs_YYYY_MM`) and configure **Firestore TTL policies** on ephemeral records (OTP sessions, rate-limit records, expired invites).
- **Versioned migrations:** Track every schema/rules change as a dated file inside `migrations/` (alongside `firestore.rules` and `firebase-blueprint.json`), test against the Firebase Emulator, and deploy rules via CI.
- **If migrating to PostgreSQL later:** Enable read replicas for reporting queries and partition `events` / `audit_logs` by month (`PARTITION BY RANGE (created_at)`).

## 5. Object Storage for User Uploads
- Move large user-uploaded PDFs, images, audio, and 3D `.glb`/`.gltf`/`.obj` files out of Firestore documents or server memory to **Firebase Cloud Storage**, **Cloudflare R2**, or **AWS S3**.
- Use short-lived **signed upload URLs**, strict MIME/extension/size validation (`src/lib/inputValidation.ts` + server magic-byte checks in `serverSecurity.ts`), and lifecycle rules to prune orphaned temp uploads.

## 6. Persistent Dead-Letter Queue (Multi-Instance)
- `serverJobQueue.ts` provides a bounded in-process exponential backoff retry queue + DLQ ring buffer for single-node deployments.
- Before running multiple instances at scale, replace the in-memory store with **Google Cloud Tasks** (native on Cloud Run) or **Redis + BullMQ** so failed background jobs persist across container restarts.

## 7. Security Environment Flags
Set these in your production host's secret manager (never commit values):
- `NODE_ENV=production`
- `FORCE_HTTPS=true` (enables automatic HTTP → HTTPS 301 redirect behind TLS proxy)
- `ENFORCE_DENY_FRAME=true` (optional; keep `false` inside AI Studio preview iframe)
- `APP_URL=https://<your-custom-domain>`
- `GEMINI_API_KEY` (server-side only)
