# Operational Runbook — TaskFlow Pro (Capstone)

**Services:** `taskflow-pro-backend` & `taskflow-pro-frontend`  
**Pipeline:** Inherited and extended from Task 4 (`ci.yml`, `cd-pipeline.yml`, `rollback.yml`, `render.yaml`)  
**Rollback SLA:** `< 5 minutes`

---

## 1. Environments & Secret Management

| Environment | URL | Deploy Trigger | Secret Store |
|---|---|---|---|
| **Local** | `http://localhost:5173` (or `8080` Compose) | `npm run dev:backend` / `docker compose up` | Local `.env` (gitignored) |
| **Staging** | `<STAGING_URL>` | Auto on merge to `main` | GitHub `staging` Env + Render Secret Store |
| **Production** | `<PROD_URL>` | Manual approval in `cd-pipeline.yml` | GitHub `production` Env + Render Secret Store |

- No `.env` or live Stripe keys (`sk_live_`, `pk_live_`) are ever allowed in Git or Docker images.

---

## 2. Deploy, Promote & Rollback

1. **PR Check:** `.github/workflows/ci.yml` runs ESLint, backend + frontend tests, Vite build, multi-stage Docker builds (`< 220 MB` backend, `< 60 MB` frontend), and `.env` leakage scan.
2. **Staging Deploy:** Merging to `main` pushes SHA-tagged images to GHCR and deploys to Render Staging, verifying `/health` and `/ready` via `scripts/verify-deploy.mjs`.
3. **Production Promotion:** Reviewer approves the `production` deployment gate in GitHub Actions to promote the exact tested SHA image.
4. **Emergency Rollback (`< 5 min`):** Run **GitHub Actions -> `Emergency Rollback (< 5 min SLA)`** (`rollback.yml`) with `environment`, known-good `target_sha`, and `reason`—or click **Rollback to this deploy** in Render Dashboard.

---

## 3. Monitoring & Troubleshooting

- **Liveness:** `GET /health` (`200` healthy, `503` unhealthy -> triggers container restart).
- **Readiness:** `GET /ready` (`200` DB connected, `503` DB disconnected).
- **Error-Rate Telemetry:** `GET /metrics` tracks `totalRequests`, `serverErrors5xx`, `errorRatePct`, `avgLatencyMs`, and dispatches alerts to `ALERT_WEBHOOK_URL` when 5xx rate `>= 5%`.
- **External Monitor:** UptimeRobot / BetterStack monitoring `/health` and `/ready` on Production and Staging.
