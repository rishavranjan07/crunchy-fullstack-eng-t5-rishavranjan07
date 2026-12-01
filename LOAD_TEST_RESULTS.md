# Load Test Results — 50 Concurrent Users (Artillery & k6)

**Tooling:** Artillery (`load-tests/artillery.yml`, `load-tests/artillery-steady.yml`) & k6 (`load-tests/k6-script.js`)  
**Target:** TaskFlow Pro Backend (`127.0.0.1:5055` against local MongoDB 5.0.19)  
**Concurrency:** 50 concurrent virtual users (`maxVusers: 50` / `arrivalRate: 50`)

---

## Run 1: Steady-State 50 Concurrent Active Users (`artillery-steady.yml`)

Each virtual user logs in (`bcrypt.compare` cost 12) and executes 5 loops of `/health`, `/api/v1/billing/plans`, `GET /api/v1/tasks`, and `POST /api/v1/tasks` (`maxVusers: 50`, 15s duration).

### Before vs. After Adding Default Pagination (`limit=50`) to `GET /api/v1/tasks`

| Metric | Before Pagination (Unbounded List) | After Pagination (`limit=50`) | Delta |
|---|---:|---:|---|
| **Total HTTP Requests** | 2,289 | 1,953 | — |
| **Failed Virtual Users** | 0 | 0 | `0%` errors |
| **Server 5xx Errors** | 0 | 0 | `0%` error rate |
| **Data Transferred** | 50,093,862 bytes (~50.1 MB) | 7,928,619 bytes (~7.9 MB) | **-84.2% payload** |
| **Median Latency (`p50`)** | 120.3 ms | **25.8 ms** | **4.66x faster** |
| **Mean Latency** | 335.0 ms | **151.2 ms** | **2.22x faster** |
| **p95 Latency** | 561.2 ms | **507.8 ms** | Improved |
| **p99 Latency** | 6,439.7 ms | **1,652.8 ms** | **3.90x faster** |
| **Final Window Steady `p95`** | 459.5 ms | **120.3 ms** | **3.82x faster** |

---

## Run 2: Cold-Signup Spike — 50 New Signups/Sec (`artillery.yml`)

Simulates 50 brand-new users registering *every second* for 15 seconds (`750` total VUs, `2,332` requests):
- **Completed Responses:** `1,623` (`1,541` HTTP 200 + `82` HTTP 201), `0` server 5xx errors
- **Socket Timeouts (`ERR_SOCKET_TIMEOUT`):** `709`
- **Median Latency (`p50`):** `1 ms` (non-auth routes)
- **p95 Latency:** `320.6 ms`
- **p99 Latency:** `4,403.8 ms`

---

## Identified Bottlenecks & Mitigations

1. **Primary CPU Bottleneck — `bcrypt` Cost Factor 12 on `UV_THREADPOOL_SIZE=4`:**
   Each `bcrypt.hash(..., 12)` or `bcrypt.compare` consumes ~250–350 ms on a libuv worker thread. Node.js defaults to 4 libuv threads (`~12–16` hashes/sec ceiling), which caused queuing when 50 new users tried to register simultaneously per second.
   - **Mitigation:** Tune `UV_THREADPOOL_SIZE` to match vCPU cores (or move hashing to a `worker_threads` pool) and enforce per-IP rate limiting on `/auth/register` and `/auth/login` in production.
2. **Primary Data Bottleneck — Unbounded Task List Serialization (Fixed):**
   Unbounded `Task.find().populate()` transferred 50 MB in 15 seconds once 500+ tasks existed. Adding default `limit=50` pagination cut payload transfer by 84% and lowered `p99` from `6.44s` to `1.65s`.

---

## Running the Load Test Yourself
```bash
# 50 concurrent active users (steady-state loop)
node load-tests/run-local-load-test.mjs artillery-steady.yml

# 50 new signups/sec spike test
node load-tests/run-local-load-test.mjs artillery.yml

# Or with k6 against live staging/production URL:
TARGET_URL=https://your-backend.onrender.com k6 run load-tests/k6-script.js
```
