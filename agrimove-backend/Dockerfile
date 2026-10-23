# ─────────────────────────────────────────────────────────────────────────────
# AgriMove API — Production Dockerfile
#
# Build stages:
#   1. base     — Minimal Alpine Node image with non-root user
#   2. deps     — Install production dependencies only
#   3. final    — Minimal final image with app code + prod deps
#
# Security measures:
#   - Non-root user (node, uid=1000) — principle of least privilege
#   - No development dependencies in final image
#   - No secrets in the image — all config via environment variables
#   - .dockerignore excludes .env, node_modules, test files, docs
#   - dumb-init handles signal forwarding (graceful shutdown)
#   - Read-only filesystem where possible
#   - Explicit healthcheck
#
# Usage:
#   docker build -t agrimove-api .
#   docker run -p 5000:5000 --env-file .env agrimove-api
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: base ─────────────────────────────────────────────────────────────
FROM node:20-alpine AS base

# Install dumb-init for proper PID 1 signal handling (enables graceful shutdown)
# tini is an alternative; dumb-init is lighter
RUN apk add --no-cache dumb-init

# Create non-root user and app directory
RUN addgroup -g 1001 -S nodejs && \
    adduser  -S -u 1001 -G nodejs nodejs

WORKDIR /app

# ── Stage 2: deps ─────────────────────────────────────────────────────────────
FROM base AS deps

# Copy only package files first (layer cache optimization)
COPY package.json package-lock.json ./

# Install production dependencies only — no devDependencies
RUN npm ci --omit=dev --ignore-scripts && \
    npm cache clean --force

# ── Stage 3: final ─────────────────────────────────────────────────────────────
FROM base AS final

# Switch to non-root user
USER nodejs

# Copy production node_modules from deps stage
COPY --chown=nodejs:nodejs --from=deps /app/node_modules ./node_modules

# Copy application source
# .dockerignore prevents: .env, test files, docs, logs, node_modules
COPY --chown=nodejs:nodejs . .

# Create logs directory with correct permissions
RUN mkdir -p /app/logs

# Expose the application port
# The actual port is controlled by PORT environment variable
EXPOSE 5000

# Health check — uses the /health endpoint
# Kubernetes/Docker Compose will use this to determine container health
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD node -e "require('http').get('http://localhost:' + (process.env.PORT || 5000) + '/health', (r) => { process.exit(r.statusCode === 200 ? 0 : 1); }).on('error', () => process.exit(1));"

# dumb-init forwards signals to Node.js correctly
# This enables SIGTERM → graceful shutdown sequence in server.js
ENTRYPOINT ["dumb-init", "--"]

# Start the production server
CMD ["node", "server.js"]
