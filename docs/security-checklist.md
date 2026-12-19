# SSAgrotech Security Checklist

Updated after Phase 5 local verification. Items requiring staging/production infrastructure or manual action remain unchecked until verified there.

## Authentication & Sessions
- [x] Passwords hashed with Argon2id (verified in `security-units.test.ts`).
- [x] Short-lived JWT access tokens (15 min) stored in memory only on frontend.
- [x] Opaque refresh tokens stored hashed in PostgreSQL (`sessions`), delivered in `HttpOnly; SameSite=Strict` cookies (`Secure` enforced in `NODE_ENV=production`).
- [x] Refresh-token rotation and family reuse revocation verified against live PostgreSQL (`phase5-auth-security.test.ts`).
- [x] Logout & logout-all revoke server-side sessions immediately (verified live).
- [x] Account deactivation revokes all active sessions immediately and blocks login (verified live).
- [x] Login brute-force protection (rate limit + progressive lockout `429 ACCOUNT_LOCKED`) verified live.
- [ ] Password reset email/SMS delivery wired in production (DB token schema & confirm endpoint complete; provider pending).
- [ ] Optional MFA (TOTP) enabled for `SUPER_ADMIN` / `ADMIN` in production.
- [ ] Legacy Google Apps Script hardcoded credential in `Code.js` (`testLogin`) rotated and removed before external deployment.

## Authorization & Data Isolation
- [x] Every protected API endpoint enforces `authenticate` + `authorize(permission)` server-side.
- [x] Cross-farmer IDOR test fails on purchases (`404`/filtered) and party ledger (`403`) — verified live.
- [x] Cross-vendor IDOR test fails on sales (`404`) — verified live.
- [x] `ORG_STAFF` blocked from purchase cancellation, bank details, and `/admin/roles` (`403`) — verified live.
- [x] `ADMIN` cannot create or deactivate `SUPER_ADMIN` (`403`) — verified live.
- [x] Bank details encrypted at rest (AES-256-GCM; raw DB plaintext absence verified live) and gated by `farmers.bank.view` / `farmers.bank.update`.
- [ ] Dedicated 64-hex-char `BANK_ENCRYPTION_KEY` configured in production secrets manager.

## API & Web Hardening
- [x] Zod `.strict()` validation rejects unexpected fields (mass-assignment defense, verified in `api-validation.test.ts`).
- [x] Helmet headers active (`x-content-type-options`, CSP, `x-powered-by` hidden) — verified.
- [x] Strict CORS origin allowlist & CSRF origin + `X-Requested-With` header check — verified.
- [x] Safe error responses — no stack traces, SQL, or Prisma error internals leaked.
- [x] CSV export formula-injection neutralization (`sanitizeCsvCell`) — verified.
- [x] Parameterized Prisma queries only & React auto-escaping (no `dangerouslySetInnerHTML`).
- [x] Request body size limit (1 MB) and per-request timeout (15s) enforced.
- [ ] `npm audit` findings resolved (see `docs/phase5-verification-report.md`).
- [ ] Production HTTPS/TLS & HSTS verified behind Cloudflare/Nginx.

## Infrastructure & Audit
- [x] Local PostgreSQL bound to `127.0.0.1:5432` (never publicly exposed).
- [x] Sensitive admin/trading/auth mutations logged to `audit_logs`.
- [x] Secrets stored in gitignored `backend/.env` (`chmod 600`) — never committed.
- [x] Local backup + SHA-256 checksum + restore drill verified (`backup.sh` & `restore-test.sh`).
- [ ] Production least-privilege DB role revoking `UPDATE`/`DELETE` on `audit_logs`.
- [ ] Automated off-host S3/R2 backup upload & retention policy configured in production.
- [ ] Staged k6 load testing (`25 → 100 → 250 → 500 → 1,000` VUs) completed on staging hardware.
