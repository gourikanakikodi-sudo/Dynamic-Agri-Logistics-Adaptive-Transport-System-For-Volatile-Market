# AgriMove — Deployment Guide

## Production Deployment Checklist

Before deploying to production, verify all items in `docs/PRODUCTION_CHECKLIST.md`.

## Environment Requirements

| Service | Minimum | Recommended |
|---|---|---|
| Node.js | 18.0 | 20 LTS |
| MongoDB | 6.0 | 7.0 Atlas M10+ |
| Memory | 512 MB | 1 GB |
| Storage | 1 GB | 10 GB |

## Deployment Options

### Option 1: Docker (Recommended)

```bash
# Build image
docker build -t agrimove-api:latest .

# Run with environment variables
docker run -d \
  --name agrimove-api \
  -p 5000:5000 \
  --env-file .env.production \
  --restart unless-stopped \
  agrimove-api:latest
```

### Option 2: Docker Compose (with local MongoDB)

Only use this for development — use Atlas for production.

```bash
docker compose up -d
```

### Option 3: Direct Node.js

```bash
NODE_ENV=production npm ci --omit=dev
NODE_ENV=production node server.js
```

## Required Environment Variables (Production)

All values must be set. The server refuses to start if any required variable is missing.

```bash
NODE_ENV=production
PORT=5000
PG_HOST=your-postgres-host
PG_PORT=5432
PG_DATABASE=agrimove
PG_USER=your_pg_user
PG_PASSWORD=your_pg_password
PG_SSL=true
CLIENT_URL=https://agrimove.in
ADDITIONAL_ORIGINS=https://app.agrimove.in,https://admin.agrimove.in
JWT_ACCESS_SECRET=<64+ char random string>
JWT_REFRESH_SECRET=<64+ char different random string>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
BCRYPT_SALT_ROUNDS=12
CLOUDINARY_CLOUD_NAME=<your-cloud>
CLOUDINARY_API_KEY=<your-key>
CLOUDINARY_API_SECRET=<your-secret>
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<gmail-address>
SMTP_PASS=<gmail-app-password>
EMAIL_FROM="AgriMove <noreply@agrimove.in>"
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=100
AUTH_RATE_LIMIT_MAX=10
OTP_EXPIRY_MINUTES=10
```

## Load Balancer Configuration

Use `/ready` as the health check endpoint:
- `/health` — liveness (is the process alive?)
- `/ready` — readiness (is MongoDB connected?)

Configure your load balancer to:
1. Check `/ready` every 10 seconds
2. Remove instance from rotation if `/ready` returns non-200 for 3 consecutive checks
3. Re-add instance after 2 consecutive successful checks

## MongoDB Atlas Setup

1. Create an M10+ cluster (production minimum)
2. Create a database user with readWrite access to the `agrimove` database
3. Whitelist your server IP(s) or use VPC peering
4. Enable connection string retry (already in the URI: `retryWrites=true`)
5. Enable Atlas monitoring and set up alerts for high connection count

## SSL/TLS

All production traffic must use HTTPS. Options:
- Nginx reverse proxy with Let's Encrypt certificates
- Load balancer SSL termination (AWS ALB, Cloudflare)
- The API itself does not handle SSL — terminate at the proxy layer

## Logging

In production, Winston writes to rotating daily log files in `/app/logs/`.
Mount this as a volume (see docker-compose.yml) or configure a log aggregation service.

Never log: passwords, JWTs, OTPs, SMTP credentials, Cloudinary secrets.

## Graceful Shutdown

The server handles `SIGTERM` and `SIGINT`:
1. Stops accepting new connections
2. Closes Socket.IO
3. Closes MongoDB connection
4. Exits with code 0

Docker sends SIGTERM before SIGKILL — the 15-second timeout ensures graceful shutdown.
