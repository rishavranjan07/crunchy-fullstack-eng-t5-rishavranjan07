# TaskFlow Pro — Capstone (Task 5)

A full-stack **MERN** Sprint Workspace product built and deployed on the **Task 4 CI/CD pipeline**, integrating **Task 2 authentication & RBAC**, **Task 3 Stripe test-mode billing & idempotent webhooks**, an **in-app tester feedback workflow**, a **50% rollout feature flag**, and **50-concurrent-user Artillery/k6 load testing**.

---

## Core Features Integrated

- **Authentication & Security (Task 2):** Bcrypt (cost 12), short-lived JWT access token held strictly in React memory (no `localStorage`), `httpOnly` rotating refresh token cookies with family reuse detection, logout `jti` TTL blacklisting, timing-attack mitigation, account lockout (5 attempts), and 3-role RBAC (`user`, `moderator`, `admin`).
- **Workspace Tasks & Plan Enforcement:** Free users can create up to 3 tasks; upgrading to **Pro** via Stripe Test Mode unlocks unlimited tasks with server-side pagination (`limit=50`).
- **Stripe Test-Mode Billing (Task 3):** Server-side catalog pricing (`$9.00` monthly / `$29.00` lifetime), raw-body Stripe webhook verification, MongoDB `eventId` idempotency, finite state machine (`created -> pending -> paid/failed -> refunded`), and refund flow.
- **Feature Flag (Stretch Goal):** Deterministic 50% cohort rollout (`sprint_templates` via `SHA-256(flag:userId) % 100 < 50`) plus Admin rollout control (`0% / 50% / 100%`).
- **In-App External Tester Feedback:** Authenticated users submit ratings & friction notes (`POST /api/v1/feedback`), triaged by moderators/admins (`GET /api/v1/feedback`).
- **CI/CD, Monitoring & Load Testing (Task 4 + 5):** Multi-stage Dockerfiles, `docker-compose.yml`, GitHub Actions PR gates, Staging auto-deploy, manual Production promotion, `< 5 min` rollback workflow, `/health`, `/ready`, `/metrics` + 5xx alerting, and 50-user Artillery/k6 load tests.

---

## Quick Start (Local Without Docker)

**Terminal 1 (Backend + Local MongoDB):**
```powershell
cd "d:\Programming World\crunchy-fullstack-eng-t5-rishavranjan07"
npm run dev:backend
```

**Terminal 2 (Frontend):**
```powershell
cd "d:\Programming World\crunchy-fullstack-eng-t5-rishavranjan07"
npm run dev:frontend
```
Open `http://localhost:5173`.

---

## Verification Commands

```powershell
npm run lint
npm test
npm run build:frontend
node load-tests/run-local-load-test.mjs artillery-steady.yml
```

---

## Capstone Documentation

- [`FEEDBACK_LOG.md`](./FEEDBACK_LOG.md) — 5+ external tester sessions, feature-flag comparison, and shipped improvement log
- [`LOAD_TEST_RESULTS.md`](./LOAD_TEST_RESULTS.md) — 50-concurrent-user Artillery load test metrics and bottleneck analysis
- [`POSTMORTEM.md`](./POSTMORTEM.md) — Engineering postmortem, root-cause bug analysis, and 2-week roadmap
- [`RUNBOOK.md`](./RUNBOOK.md) — Deployment, staging->prod promotion, monitoring, and rollback guide
