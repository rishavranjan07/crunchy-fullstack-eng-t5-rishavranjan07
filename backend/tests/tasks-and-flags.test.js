import test, { describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import app from "../src/app.js";
import { User } from "../src/modules/auth/user.model.js";
import { tokenService } from "../src/modules/auth/token.service.js";
import { computeUserBucket } from "../src/modules/flags/featureFlag.service.js";
import { initTestDB, closeTestDB, cleanCollections } from "./test-helper.js";

describe("Tasks Plan Limit, Feedback & 50% Feature Flag", () => {
  before(async () => {
    await initTestDB();
  });

  after(async () => {
    await closeTestDB();
  });

  beforeEach(async () => {
    await cleanCollections();
  });

  test("Free user is capped at 3 tasks; Pro user can create > 3 tasks", async () => {
    const reg = await request(app).post("/api/v1/auth/register").send({
      name: "Free User",
      email: "free@example.com",
      password: "Password123!",
    });
    const token = reg.body.data.accessToken;
    const userId = reg.body.data.user.id;

    for (let i = 1; i <= 3; i++) {
      const r = await request(app)
        .post("/api/v1/tasks")
        .set("Authorization", `Bearer ${token}`)
        .send({ title: `Task ${i}` });
      assert.equal(r.status, 201);
    }

    const fourth = await request(app)
      .post("/api/v1/tasks")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Task 4 blocked" });
    assert.equal(fourth.status, 403);
    assert.equal(fourth.body.error.code, "PLAN_LIMIT_REACHED");

    // Upgrade to pro -> 4th task succeeds
    await User.findByIdAndUpdate(userId, { plan: "pro" });
    const fourthPro = await request(app)
      .post("/api/v1/tasks")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Task 4 unlocked" });
    assert.equal(fourthPro.status, 201);
  });

  test("Feature flag rolls out sprint_templates deterministically to ~50% cohort and supports admin override", async () => {
    let enabledCount = 0;
    for (let i = 0; i < 100; i++) {
      if (computeUserBucket(`user_${i}`, "sprint_templates") < 50) {
        enabledCount += 1;
      }
    }
    assert.ok(enabledCount > 30 && enabledCount < 70, `Expected ~50 enabled, got ${enabledCount}`);

    const admin = await User.create({
      name: "Flag Admin",
      email: "flagadmin@example.com",
      password: "Password123!",
      role: "admin",
    });
    const adminToken = tokenService.generateAccessToken(admin).token;

    const patch = await request(app)
      .patch("/api/v1/admin/flags/sprint_templates")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ rolloutPercentage: 100 });
    assert.equal(patch.status, 200);
    assert.equal(patch.body.data.rolloutPercentage, 100);

    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${adminToken}`);
    assert.equal(me.body.data.flags.sprint_templates, true);
  });

  test("External tester feedback can be submitted and viewed by moderator", async () => {
    const reg = await request(app).post("/api/v1/auth/register").send({
      name: "External Tester",
      email: "ext@example.com",
      password: "Password123!",
    });
    const testerToken = reg.body.data.accessToken;

    const fb = await request(app)
      .post("/api/v1/feedback")
      .set("Authorization", `Bearer ${testerToken}`)
      .send({
        rating: 4,
        stuckArea: "signup",
        comment: "Password rule hint helped after first error",
      });
    assert.equal(fb.status, 201);

    const mod = await User.create({
      name: "Mod",
      email: "mod2@example.com",
      password: "Password123!",
      role: "moderator",
    });
    const modToken = tokenService.generateAccessToken(mod).token;

    const list = await request(app)
      .get("/api/v1/feedback")
      .set("Authorization", `Bearer ${modToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.count, 1);
  });
});
