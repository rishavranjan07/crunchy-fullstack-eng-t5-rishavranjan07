import test from "node:test";
import assert from "node:assert/strict";
import { getApiBaseUrl } from "../src/api.js";

test("getApiBaseUrl normalizes trailing slash", () => {
  assert.equal(getApiBaseUrl({}), "");
  assert.equal(
    getApiBaseUrl({ VITE_API_BASE_URL: "https://api.taskflow.example.com/" }),
    "https://api.taskflow.example.com"
  );
});
