# YOUPI PG V2 — Deployment & SCARVEX EDU AI Integration Guide

This guide is grounded strictly in the official [`gxurav1710/YouPI-PG`](https://github.com/gxurav1710/YouPI-PG) repository analysis (verified directly from its `package.json`, `Dockerfile`, `docker-compose.yml`, `render.yaml`, `vercel.json`, `openapi.yaml`, `ARCHITECTURE.md`, `PAYMENT_INTEGRATION_GUIDE.md`, `DEPLOYMENT_CHECKLIST.md`, `SECURITY_AUDIT.md`, `packages/merchant-sdk/src/`, `packages/core/src/webhook-engine.js`, and `apps/payment-api/src/routes/payments.routes.js`).

> **Important Safety Notice (from upstream `SECURITY_AUDIT.md` & `README.md`)**:
> Upstream YOUPI PG V2 explicitly marks itself **`EXPERIMENTAL; NOT APPROVED FOR REAL-MONEY PRODUCTION`**.
> - Keep testing to **synthetic orders** and low-value authorized account tests (**<= 20 tx/day**).
> - An SMS/email alert (`OBSERVED_SUCCESS`), browser callback, or even a signed webhook alone does **not** prove bank settlement.
> - SCARVEX EDU AI **never** unlocks a paid subscription from frontend callbacks or `OBSERVED_SUCCESS`. Subscriptions activate **only** after `RECONCILED` settlement (`method: 'UPI'` / `'MANUAL_UPI'` and `settlementState: 'RECONCILED'`) is verified both by HMAC-SHA256 webhook signature and server-side check (`GET /api/v1/payments/:id`) or authenticated admin reconciliation.

---

## 1. Repository Service Topology & Runtime Requirements

- **Node.js runtime:** `>= 24.22.1` (upstream `package.json` `engines.node` and `Dockerfile` `node:24-alpine`; compiles `better-sqlite3` native binding in builder stage).
- **Database:** Built-in SQLite (`data/youpi_pg.sqlite`, WAL mode) with optional PostgreSQL (`DATABASE_URL`).
  - **Persistence warning:** Upstream `render.yaml` declares a free service **without** a persistent disk. Do **not** use ephemeral container filesystems for real orders — attach a persistent volume at `/app/data` (or configure managed PostgreSQL).
- **Full Multi-Service Port Map:**

| Service | Port | Entrypoint | Health Route | Exposure |
| :--- | :---: | :--- | :--- | :--- |
| Payment Core API | `6100` | `apps/payment-api/src/index.js` | `GET /health` | Public (via HTTPS proxy) |
| Checkout Portal & `youpi.js` | `7000` | `apps/checkout-portal/src/index.js` | `GET /health` | Public (proxies `/api/*` → `6100`) |
| Merchant Admin | `6001` | `apps/merchant-admin/src/index.js` | `GET /health` | **Private / VPN / Tunnel only** |
| Demo Store | `5000` | `apps/coin-wallet-store/src/index.js` | `GET /health` | Optional / Demo only |
| Control Center | `8090` | `apps/control-center/src/index.js` | `GET /health` | **Private / Loopback only** |
| SMS Observer | `6002` | `apps/sms-observer/src/index.js` | `GET /health` | Internal only |
| Gmail Observer | `6003` | `apps/gmail-observer/src/index.js` | `GET /health` | Internal only |
| Android Observer APK | N/A | Native Android foreground app | N/A | Optional hardware device |

---

## 2. Mobile-Friendly Cloud Deployment (Operable from Android Browser)

You do **not** need a desktop terminal to deploy the gateway if you use a GitHub-connected Docker host:

### Recommended Option A — Persistent Docker Cloud Host (Railway / Fly.io / VPS + Dokploy/Coolify)
1. In Android Chrome, open your GitHub account and **fork** `https://github.com/gxurav1710/YouPI-PG` (recommended so you control upgrades and branch pins).
2. Connect your cloud host (e.g., Railway or Render Paid with Disk) to your forked repository using the root **`Dockerfile`**.
3. **Attach a persistent volume** mounted at **`/app/data`** (minimum 1 GB) so `youpi_pg.sqlite` and `data/.secrets/` survive restarts and redeploys.
4. Set **Restart Policy** to `unless-stopped` (or `always`) and **Health Check Path** to `/health` on port **`6100`** (or **`7000`** if exposing Checkout Portal as the primary public service, since Checkout Portal proxies `/api/*` to `6100`).
5. Expose **HTTPS** via your host's custom domain (e.g. `pay.yourdomain.com`). Keep ports `6001` (Merchant Admin), `6002`, `6003`, and `8090` private behind tunnel/VPN or basic auth — never expose unauthenticated operator panels on the public internet.
6. Set required **Environment Variables** securely in your host's dashboard:
   - `NODE_ENV=production`
   - `YOUPI_MODE=production`
   - `YOUPI_BIND_HOST=0.0.0.0`
   - `USE_SQLITE_FALLBACK=true` (with persistent volume `/app/data`) **OR** `DATABASE_URL=postgresql://...`
   - `SQLITE_DB_PATH=/app/data/youpi_pg.sqlite`
   - `BASE_PAYMENT_API_URL=https://pay.yourdomain.com`
   - `BASE_CHECKOUT_URL=https://pay.yourdomain.com`
   - `CHECKOUT_PUBLIC_URL=https://pay.yourdomain.com`
   - `YOUPI_ALLOWED_ORIGINS=https://scarvexeduai.ai.studio`
   - `YOUPI_ALLOWED_RETURN_ORIGINS=https://scarvexeduai.ai.studio`
   - `CHECKOUT_FRAME_ANCESTORS=https://scarvexeduai.ai.studio`
   - `ENCRYPTION_MASTER_KEY=<64 hex chars — generate via host secret generator>`
   - `JWT_SECRET=<long random secret>`
   - `ADMIN_API_TOKEN=<64 hex chars>`
   - `INITIAL_ADMIN_EMAIL=<your-admin-email>`
   - `INITIAL_ADMIN_PASSWORD=<strong unique password>`
   - `YOUPI_ALLOW_DEV_TOOLS=false`
   - `YOUPI_EXPOSE_DEV_OTP=false`
7. Deploy and confirm from Android Chrome:
   - `https://pay.yourdomain.com/health` returns JSON `{"status":"UP"...}`
   - `https://pay.yourdomain.com/youpi.js` serves the official JavaScript SDK.

### Option B — Vercel Services (Beta — Note Caveats)
The upstream repo includes `vercel.json` defining multi-service bindings (`payment-api`, `checkout-portal`, `merchant-admin`, `control-center`, `gmail-observer`, `sms-observer`, `payment-help`, `coin-wallet-store`). Note that upstream `docs/DEPLOYMENT.md` warns Vercel Services is **beta** and recommends a native/persistent Docker host for SQLite + long-lived observer processes.

---

## 3. Merchant Configuration (After Gateway Is Running)

1. Open your private **Merchant Admin** (`:6001` via tunnel/VPN or `/admin/` on Vercel).
2. Sign in with `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` (configured in your host secrets).
3. Go to **Receiving Accounts** and add your authorized UPI VPA (e.g., `merchant@ybl`) and payee name, **only with explicit authorization of the bank account holder**.
4. In **Merchant Settings / API Credentials**:
   - Copy your public **Merchant ID** (`YOUPI_MERCHANT_ID`).
   - **Rotate** the secret **Merchant API Key** (`YOUPI_MERCHANT_API_KEY`) — never leave default keys active.
   - Set **Webhook URL** to:
     `https://scarvexeduai.ai.studio/api/payment/webhook`
   - Copy or generate a separate strong **Webhook Secret** (`YOUPI_WEBHOOK_SECRET`).
5. Back in **SCARVEX EDU AI** server secrets (NOT `VITE_*` variables!), set:
   - `YOUPI_API_URL=https://pay.yourdomain.com`
   - `YOUPI_CHECKOUT_URL=https://pay.yourdomain.com`
   - `YOUPI_MERCHANT_ID=<your-merchant-id>`
   - `YOUPI_MERCHANT_API_KEY=<your-rotated-api-key>`
   - `YOUPI_WEBHOOK_SECRET=<your-webhook-secret>`
   - `YOUPI_RETURN_URL=https://scarvexeduai.ai.studio/complete`
   - `YOUPI_ALLOW_LOCALHOST=false`
   - `YOUPI_REQUIRE_GATEWAY_RECHECK=true`

---

## 4. Exact Wire Contract Implemented in SCARVEX EDU AI

- **Create Payment Session:** `POST ${YOUPI_API_URL}/api/v1/payments`
  - Headers: `Content-Type: application/json`, `X-Merchant-Id`, `X-Merchant-Key`, `Idempotency-Key`
  - Body: `{ orderId, amount, currency: "INR", returnUrl, metadata }`
- **Check Payment Status (Independent Recheck):** `GET ${YOUPI_API_URL}/api/v1/payments/:paymentId`
  - Header: `X-Merchant-Key`
- **Cancel Payment Session:** `POST ${YOUPI_API_URL}/api/v1/checkout/:paymentId/cancel`
- **Receive Signed Webhook:** `POST /api/payment/webhook` (raw bytes preserved before JSON parsing)
  - Headers: `X-Gateway-Event`, `X-Gateway-Signature` (`sha256=...`), `X-Gateway-Signature-V2` (`sha256=HMAC(timestamp.rawBody)`), `X-Gateway-Delivery-Id`, `X-Gateway-Timestamp`
  - Subscription unlock rule: **only** when `event === 'RECONCILED'`, `method` is `'UPI'` or `'MANUAL_UPI'`, `settlementState === 'RECONCILED'`, `orderId`/`paymentId`/`amountPaise`/`currency` match our stored order, delivery ID has not been processed before, and independent status verification succeeds.
