import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 50,
  duration: "20s",
  thresholds: {
    http_req_failed: ["rate<0.02"],
    http_req_duration: ["p(95)<800"],
  },
};

const BASE_URL = __ENV.TARGET_URL || "http://127.0.0.1:5000";

export default function () {
  const healthRes = http.get(`${BASE_URL}/health`);
  check(healthRes, { "health is 200": (r) => r.status === 200 });

  const plansRes = http.get(`${BASE_URL}/api/v1/billing/plans`);
  check(plansRes, { "plans is 200": (r) => r.status === 200 });

  sleep(0.5);
}
