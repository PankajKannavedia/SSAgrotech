# SSAgrotech Load-Testing Strategy (k6)

Target: verify capacity progressively up to **1,000 simultaneous virtual users** before making any production sizing claim.

## Stages
1. `25 VUs` (2 min) — baseline latency & error rate.
2. `100 VUs` (3 min) — typical active trading window.
3. `250 VUs` (3 min) — heavy morning dispatch/market peak.
4. `500 VUs` (3 min) — stress threshold check (connection pool & CPU).
5. `1,000 VUs` (5 min) — target concurrency test.

## Metrics to Record per Stage
- p50 / p95 / p99 HTTP latency (target p95 < 400 ms for reads, < 600 ms for writes).
- Error rate (target < 1%).
- Throughput (requests/sec).
- PostgreSQL active connections, lock waits, slow queries (`pg_stat_statements`).
- Node.js heap/RSS, event-loop lag, CPU%.
- Redis memory & hit ratio (when enabled).

## Running the Smoke Script
```bash
k6 run -e BASE_URL=https://staging-api.example.com/api/v1 docs/k6-smoke.js
```

Never run load tests directly against production without maintenance approval and isolated test accounts.
