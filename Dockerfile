# =============================================================================
# SCARVEX EDU AI — Production Dockerfile (Vite SPA + Express TypeScript Server)
# Ensures Fly.io / cloud deploys build SCARVEX EDU AI on port 3000 instead of
# picking up nested subproject Dockerfiles (e.g., gpu-worker/).
# =============================================================================

FROM node:24-alpine AS builder
WORKDIR /app

# Copy dependency manifest first for better layer caching
COPY package.json ./
# Install full deps for Vite build (legacy-peer-deps avoids npm 11 ERESOLVE on @typescript-eslint's TS <6.1 peer bound)
RUN npm install --include=dev --legacy-peer-deps --no-audit --no-fund

# Copy SCARVEX EDU AI source files (nested subprojects excluded via .dockerignore)
COPY . .

# Build production Vite frontend bundle into /app/dist
RUN npm run build

# Prune devDependencies after Vite build
RUN npm prune --omit=dev

# -----------------------------------------------------------------------------
# Production Runner
# -----------------------------------------------------------------------------
FROM node:24-alpine AS runner
ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app

# Run as non-root user
RUN addgroup -S -g 1001 scarvex && adduser -S -u 1001 -G scarvex scarvex

# Copy runtime dependencies, built frontend, and Express TypeScript modules
COPY --from=builder --chown=scarvex:scarvex /app/package.json ./
COPY --from=builder --chown=scarvex:scarvex /app/node_modules ./node_modules
COPY --from=builder --chown=scarvex:scarvex /app/dist ./dist
COPY --from=builder --chown=scarvex:scarvex /app/public ./public
COPY --from=builder --chown=scarvex:scarvex /app/firebase-applet-config.json ./
COPY --from=builder --chown=scarvex:scarvex /app/metadata.json ./
COPY --from=builder --chown=scarvex:scarvex /app/index.html ./
COPY --from=builder --chown=scarvex:scarvex /app/server*.ts ./
COPY --from=builder --chown=scarvex:scarvex /app/src/lib ./src/lib
COPY --from=builder --chown=scarvex:scarvex /app/src/types ./src/types

# Writable runtime directories for uploads and local append-only security/payment stores
RUN mkdir -p /app/.data /app/.scarvex_uploads && chown -R scarvex:scarvex /app/.data /app/.scarvex_uploads

USER scarvex
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.ts"]
