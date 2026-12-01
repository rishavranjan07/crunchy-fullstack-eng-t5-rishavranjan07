import test, { describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import Stripe from "stripe";

import app, { setForcedUnhealthy } from "../src/app.js";
import { env } from "../src/config/env.js";
import { User } from "../src/modules/auth/user.model.js";
import { PaymentOrder } from "../src/modules/billing/paymentOrder.model.js";
import { initTestDB, closeTestDB, cleanCollections } from "./test-helper.js";

const stripe = new Stripe(env.STRIPE_SECRET_KEY);

describe("Stripe Billing, Webhook Idempotency, Refunds & Health Probes", () => {
  before(async () => {
    await initTestDB();
  });

  after(async () => {
    setForcedUnhealthy(false);
    await closeTestDB();
  });

  beforeEach(async () => {
    setForcedUnhealthy(false);
    await cleanCollections();
  });

  test("Billing order uses server-side catalog pricing and rejects tampered amounts", async () => {
    const reg = await request(app).post("/api/v1/auth/register").send({
      name: "Buyer",
      email: "buyer@example.com",
      password: "Password123!",
    });
    const token = reg.body.data.accessToken;

    const tampered = await request(app)
      .post("/api/v1/billing/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ planId: "pro_lifetime", amount: 1 });
    assert.equal(tampered.status, 400);

    const orderRes = await request(app)
      .post("/api/v1/billing/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ planId: "pro_lifetime" });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.body.data.amount, 2900);
    assert.equal(orderRes.body.data.status, "created");
  });

  test("Unsigned webhook rejected; signed webhook replayed 5x upgrades user to Pro exactly once", async () => {
    const reg = await request(app).post("/api/v1/auth/register").send({
      name: "Pro Upgrade User",
      email: "upgrade@example.com",
      password: "Password123!",
    });
    const token = reg.body.data.accessToken;
    const userId = reg.body.data.user.id;

    const orderRes = await request(app)
      .post("/api/v1/billing/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ planId: "pro_monthly" });
    const orderId = orderRes.body.data._id;

    const payload = JSON.stringify({
      id: "evt_t5_replay_5x",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_t5_001",
          object: "checkout.session",
          payment_status: "paid",
          payment_intent: "pi_test_t5_001",
          amount_total: 900,
          metadata: { orderId, userId },
        },
      },
    });

    // Unsigned fails
    const unsigned = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .send(payload);
    assert.equal(unsigned.status, 400);

    const sig = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: env.STRIPE_WEBHOOK_SECRET,
    });

    for (let i = 1; i <= 5; i++) {
      const res = await request(app)
        .post("/api/v1/webhooks/stripe")
        .set("Content-Type", "application/json")
        .set("stripe-signature", sig)
        .send(payload);
      assert.equal(res.status, 200);
      assert.equal(res.body.duplicate, i > 1);
      assert.equal(res.body.stateChanged, i === 1);
    }

    const updatedUser = await User.findById(userId);
    assert.equal(updatedUser.plan, "pro");

    const updatedOrder = await PaymentOrder.findById(orderId);
    assert.equal(updatedOrder.status, "paid");
  });

  test("Health and readiness probes respond 200 when healthy and 503 when unhealthy", async () => {
    assert.equal((await request(app).get("/health")).status, 200);
    assert.equal((await request(app).get("/ready")).status, 200);

    setForcedUnhealthy(true);
    assert.equal((await request(app).get("/health")).status, 503);
    assert.equal((await request(app).get("/ready")).status, 503);
  });
});
