# Postmortem — TaskFlow Pro (Capstone)

**Author:** Rishav Ranjan (`crunchy-fullstack-eng-t5-rishavranjan07`)  
**Product:** TaskFlow Pro (MERN Stack + JWT Refresh Rotation + Stripe Test Mode + T4 CI/CD)  
**Date:** December 2026  

---

## 1. What Went Well
- **End-to-End Integration Held Under Pressure:** Combining Task 1's Zod/MongoDB architecture, Task 2's refresh-token rotation + RBAC, Task 3's Stripe webhook idempotency + state machine, and Task 4's CI/CD gates produced a cohesive SaaS product where authentication, free-tier gating (3 tasks), and Stripe Pro upgrades fit naturally together.
- **In-Memory Session Security:** Keeping the short-lived JWT access token strictly in React memory while storing the rotating refresh token in an `httpOnly` cookie completely avoided `localStorage` XSS token exposure without degrading page-reload UX (silent refresh on boot).
- **Load Testing Exposed Real Bottlenecks Early:** Running Artillery at 50 concurrent users revealed two concrete performance bottlenecks before production users ever hit them.

---

## 2. The Bug That Cost the Most Time (and Why)

### Bug: Silent Request Stalls & `ERR_SOCKET_TIMEOUT` Under 50-User Concurrent Signups + Unbounded List Payloads
During our first 50-concurrent-user Artillery run (`load-tests/artillery.yml`, `arrivalRate: 50` for 15s = 750 new signups), **709 out of 750 virtual users failed with `ERR_SOCKET_TIMEOUT`**, even though `/health` and `/api/v1/billing/plans` responded with a `1 ms` median latency and `0` server 5xx errors.

#### Root Cause Analysis
1. **Libuv Threadpool Saturation (`bcrypt` Cost Factor 12):**
   Every `POST /api/v1/auth/register` call executed `bcrypt.hash(password, 12)`, taking ~250–350 ms of CPU time on Node.js's default 4-thread `libuv` pool (`UV_THREADPOOL_SIZE=4`). At 50 new signups/sec, throughput capped at ~12–16 hashes/sec, causing a growing backlog in the threadpool queue until Artillery hit its 10s socket timeout.
2. **Unbounded `GET /api/v1/tasks` Serialization:**
   In our steady-state 50-VU loop (`load-tests/artillery-steady.yml`), `GET /api/v1/tasks` originally returned *every* task without pagination. As 545 tasks accumulated, every poll serialized all 500+ populated documents (`50 MB` downloaded in 15 seconds, pushing `p99` latency to `6,439.7 ms`).

#### Fix Applied & Lesson Learned
- **Immediate Fix:** Added server-side pagination (`page` & `limit`, default `50`, max `100`) to `GET /api/v1/tasks` ([`backend/src/modules/tasks/task.routes.js`](backend/src/modules/tasks/task.routes.js)), bounding response payload size regardless of workspace age.
- **Architecture Lesson:** Security primitives like `bcrypt` cost 12 must be benchmarked against threadpool concurrency (`UV_THREADPOOL_SIZE`), and *every* list endpoint must enforce a default `limit` from day one—not as an afterthought.

*(Secondary operational lesson: In earlier local testing on Windows, `MongoMemoryServer` hung trying to download binaries on slow connections and `mongod 8.3` failed with `STATUS_ENTRYPOINT_NOT_FOUND` due to missing runtime DLLs—solved cleanly by pinning our local dev/test helper to the verified cached `mongod 5.0.19` binary while CI uses `mongo:7` containers.)*

---

## 3. What We Would Architect Differently Next Time

1. **Offload Password Hashing / Tune `UV_THREADPOOL_SIZE` + Worker Threads:**
   Set `UV_THREADPOOL_SIZE` to match available vCPUs (or run Argon2id / bcrypt inside a dedicated `worker_threads` pool) and protect `/auth/register` + `/auth/login` behind an explicit queue/concurrency cap so auth spikes never starve other requests sharing `libuv`.
2. **Same-Origin Reverse Proxy in Production:**
   Serving the React SPA and Express API behind a single domain (or Cloudflare/Nginx reverse proxy) eliminates cross-origin `SameSite=None; Secure` cookie headaches on Safari/iOS browsers that block third-party cookies by default.
3. **Database-Backed Rate Limiter (Redis):**
   `express-rate-limit` currently uses an in-memory store. Scaling the backend horizontally to 2+ replicas would split rate-limit counters across pods; migrating to `rate-limit-redis` would enforce global limits cleanly.
4. **Automated Reconciliation Cron:**
   Running a scheduled reconciliation job (like Task 3's `reconcile.js`) on a 15-minute cron would automatically heal any missed Stripe webhooks in production.

---

## 4. What We Would Do With Two More Weeks

1. **Email Verification & Password Reset Flows:** Signed, single-use, short-lived reset tokens with full session revocation upon reset.
2. **Real-Time Collaborative Sprint Updates (WebSockets / SSE):** Live board updates when team members or moderators move task statuses.
3. **Redis Caching + Cursor Pagination:** Cache `GET /api/v1/billing/plans` and `FeatureFlag` definitions in Redis, and move `GET /api/v1/tasks` from offset pagination to cursor pagination for large workspaces.
4. **End-to-End Playwright Browser Tests in CI:** Run automated browser tests covering login -> task limit -> Stripe checkout -> webhook -> feedback submission on every PR against the Docker Compose stack.
