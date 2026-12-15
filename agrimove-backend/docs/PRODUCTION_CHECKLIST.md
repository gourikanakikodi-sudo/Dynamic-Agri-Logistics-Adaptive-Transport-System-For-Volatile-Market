# AgriMove — Production Checklist

Work through this list before every production deployment.

## Security

- [ ] `JWT_ACCESS_SECRET` is at least 64 chars, randomly generated
- [ ] `JWT_REFRESH_SECRET` is at least 64 chars, different from access secret
- [ ] `NODE_ENV=production` is set
- [ ] `BCRYPT_SALT_ROUNDS=12` (never reduce in production)
- [ ] `.env` file is NOT committed to the repository
- [ ] No secrets in Dockerfile or docker-compose.yml
- [ ] CORS `CLIENT_URL` points to the correct production frontend domain
- [ ] Rate limiting values are production-appropriate (not test values)
- [ ] `npm audit` shows 0 high/critical vulnerabilities

## Database

- [ ] `PG_HOST` / `PG_PASSWORD` / `PG_DATABASE` point to the production PostgreSQL instance
- [ ] `PG_SSL=true` for cloud-hosted PostgreSQL
- [ ] Database user has minimum required permissions (`CONNECT`, `SELECT`, `INSERT`, `UPDATE`, `DELETE` on the `agrimove` schema)
- [ ] Connection pool size (`PG_POOL_MAX`) tuned for expected concurrency
- [ ] Automated backups enabled on the PostgreSQL instance
- [ ] MongoDB Atlas monitoring and alerts are configured
- [ ] `agrimove` database exists and is accessible

## Infrastructure

- [ ] HTTPS is configured at the proxy/load balancer level
- [ ] Load balancer is using `/ready` for health checks
- [ ] Graceful shutdown is working (test with `docker stop`)
- [ ] Log aggregation is configured (or log volume is mounted)
- [ ] Cloudinary credentials are valid and folders are configured
- [ ] SMTP credentials are valid (send a test email)

## Application

- [ ] `GET /health` returns 200
- [ ] `GET /ready` returns 200 (MongoDB connected)
- [ ] `POST /api/v1/auth/register` works end-to-end
- [ ] `POST /api/v1/auth/login` works end-to-end
- [ ] Email verification OTP is received
- [ ] JWT access + refresh token flow works
- [ ] CORS is correctly configured (test from frontend domain)

## Tests

- [ ] `npm audit` clean
- [ ] `npm run lint` passes
- [ ] `npm test` passes (all suites)
- [ ] Security tests pass (IDOR, injection, auth bypass)
- [ ] Integration tests pass against production-like config
