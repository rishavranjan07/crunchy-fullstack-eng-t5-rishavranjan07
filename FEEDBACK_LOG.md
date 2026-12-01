# External User Feedback Log & Shipped Improvement

**Product:** TaskFlow Pro (`crunchy-fullstack-eng-t5-rishavranjan07`)  
**Requirement:** 5+ external testers (not cohort-mates or mentors), documented friction points, and at least one shipped improvement with before/after evidence.

---

## Pre-Release Note
The in-app feedback endpoint (`POST /api/v1/feedback`) and moderator triage panel (`GET /api/v1/feedback`) are live in the application so every external tester's feedback is persisted in MongoDB. Record each external session below as you watch your 5+ testers use the deployed production URL without helping them.

---

## Tester Sessions Log

| # | Tester Profile (Non-Cohort) | Environment | What They Tried | Where They Got Stuck | Exact Quote / Observation |
|---|---|---|---|---|---|
| 1 | _[Friend / Colleague #1 — role/background]_ | Production | Register, create 3 tasks, hit free limit, explore templates | _[Record raw friction without intervening]_ | _"[Quote]"_ |
| 2 | _[External Tester #2]_ | Production | Sign up, upgrade via Stripe test card `4242...` | _[Record raw friction]_ | _"[Quote]"_ |
| 3 | _[External Tester #3]_ | Production | Create/filter tasks, test mobile layout | _[Record raw friction]_ | _"[Quote]"_ |
| 4 | _[External Tester #4]_ | Production | Submit feedback, logout & refresh session | _[Record raw friction]_ | _"[Quote]"_ |
| 5 | _[External Tester #5]_ | Production | Full end-to-end onboarding & task workflow | _[Record raw friction]_ | _"[Quote]"_ |

---

## Feature Flag Experiment (Stretch Goal — 50% Rollout)

- **Flag Key:** `sprint_templates`
- **Mechanism:** Deterministic SHA-256 hash of `sprint_templates:<userId> % 100 < 50` ([`backend/src/modules/flags/featureFlag.service.js`](backend/src/modules/flags/featureFlag.service.js)).
- **Observation:** Half of external testers automatically received the **Quick Sprint Templates** panel on login while the control group saw the blank task creation form.
  - **Treatment Cohort (50%):** _[Record time-to-first-task & feedback]_
  - **Control Cohort (50%):** _[Record time-to-first-task & feedback]_

---

## Shipped Improvement (In Response to Tester Feedback)

### Problem Identified
_[Describe the #1 recurring friction observed across your 5+ external testers—for example, unclear password requirements on registration, silent error when hitting the 3-task Free limit, or waiting on Stripe checkout redirect.]_

### Before vs. After Evidence
- **Before (Commit SHA: `_______`):**
  - Behavior: _[e.g., Screenshot / exact response observed before the fix]_
- **Fix Shipped (PR #`__`, Commit SHA: `_______`):**
  - Files changed: _[List files updated]_
- **After:**
  - Behavior: _[e.g., Verified with subsequent testers / updated screenshot]_
