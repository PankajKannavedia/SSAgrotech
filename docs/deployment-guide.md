# SSAgrotech Deployment Guide

## 1. Local Development
1. Copy `.env.example` to `backend/.env` and generate a strong `JWT_ACCESS_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
2. Start PostgreSQL 16 (choose one):
   - **Docker Compose**: `docker compose -f infrastructure/docker/docker-compose.yml up -d postgres`
   - **Homebrew**: `brew install postgresql@16 && brew services start postgresql@16`
   - **External Dev DB**: set `DATABASE_URL` and `DIRECT_URL` in `backend/.env`.
3. Run migrations & seed base roles/permissions/products:
   ```bash
   cd backend
   npm install
   npx prisma migrate dev --name init
   # Optional: provide BOOTSTRAP_ADMIN_EMAIL / NAME / PASSWORD in env to create the first Super Admin
   npm run seed
   npm run dev
   ```
4. Start the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## 2. Staging
- Frontend: Cloudflare Pages connected to staging branch (`VITE_API_BASE_URL` pointing to staging API).
- Backend: Railway or Render (1 small instance, `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`).
- Database: Managed PostgreSQL with automated backups.

## 3. Initial Low-Cost Production
- Same topology with strict CORS allowlist, Cloudflare WAF/TLS, daily off-host `pg_dump` backups via `infrastructure/scripts/backup.sh`, and restore testing via `restore-test.sh`.

## 4. Scaled Production (Target: 1,000 Concurrent Users)
- Only size and launch after completing staged k6 testing (`docs/load-testing-k6.md`).
- 2–4 stateless Node instances behind Nginx/LB, PgBouncer connection pooling, dedicated PostgreSQL instance, managed Redis for distributed rate limiting/caching/BullMQ workers.
