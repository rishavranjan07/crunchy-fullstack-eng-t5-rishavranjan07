import test, { describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import app from "../src/app.js";
import { User } from "../src/modules/auth/user.model.js";
import { tokenService } from "../src/modules/auth/token.service.js";
import { initTestDB, closeTestDB, cleanCollections } from "./test-helper.js";

describe("Auth, Refresh Rotation, Lockout & RBAC", () => {
  before(async () => {
    await initTestDB();
  });

  after(async () => {
    await closeTestDB();
  });

  beforeEach(async () => {
    await cleanCollections();
  });

  test("Registration rejects role escalation and sets httpOnly refresh cookie", async () => {
    const badRes = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Attacker",
        email: "attacker@example.com",
        password: "Password123!",
        role: "admin",
      });
    assert.equal(badRes.status, 400);

    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Rishav Tester",
        email: "tester@example.com",
        password: "Password123!",
      });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.user.role, "user");
    assert.equal(res.body.data.user.plan, "free");
    assert.match(res.headers["set-cookie"][0], /HttpOnly/i);
  });

  test("Refresh rotation detects replay and revokes session; logout blacklists access token", async () => {
    const reg = await request(app).post("/api/v1/auth/register").send({
      name: "Rotate User",
      email: "rotate@example.com",
      password: "Password123!",
    });
    const cookie1 = reg.headers["set-cookie"][0];
    const access1 = reg.body.data.accessToken;

    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", cookie1);
    assert.equal(refreshRes.status, 200);
    const access2 = refreshRes.body.data.accessToken;
    assert.notEqual(access2, access1);

    // Replaying consumed cookie1 triggers 403 TOKEN_REUSE_DETECTED
    const replay = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", cookie1);
    assert.equal(replay.status, 403);
    assert.equal(replay.body.error.code, "TOKEN_REUSE_DETECTED");

    // Logout blacklists access2
    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${access2}`);
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${access2}`);
    assert.equal(meAfterLogout.status, 401);
    assert.equal(meAfterLogout.body.error.code, "TOKEN_REVOKED");
  });

  test("Account lockout triggers after 5 failed attempts", async () => {
    await request(app).post("/api/v1/auth/register").send({
      name: "Lock User",
      email: "lock@example.com",
      password: "Password123!",
    });

    for (let i = 0; i < 5; i++) {
      const fail = await request(app).post("/api/v1/auth/login").send({
        email: "lock@example.com",
        password: "WrongPassword1!",
      });
      assert.equal(fail.status, 401);
    }

    const locked = await request(app).post("/api/v1/auth/login").send({
      email: "lock@example.com",
      password: "Password123!",
    });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.error.code, "ACCOUNT_LOCKED");
  });

  test("RBAC enforces user, moderator, and admin permissions server-side", async () => {
    const user = await User.create({
      name: "Regular",
      email: "u@example.com",
      password: "Password123!",
      role: "user",
    });
    const mod = await User.create({
      name: "Mod",
      email: "m@example.com",
      password: "Password123!",
      role: "moderator",
    });
    const admin = await User.create({
      name: "Admin",
      email: "a@example.com",
      password: "Password123!",
      role: "admin",
    });

    const userTok = tokenService.generateAccessToken(user).token;
    const modTok = tokenService.generateAccessToken(mod).token;
    const adminTok = tokenService.generateAccessToken(admin).token;

    // Feedback list: user -> 403, mod -> 200
    assert.equal(
      (await request(app).get("/api/v1/feedback").set("Authorization", `Bearer ${userTok}`)).status,
      403
    );
    assert.equal(
      (await request(app).get("/api/v1/feedback").set("Authorization", `Bearer ${modTok}`)).status,
      200
    );

    // Admin users list: mod -> 403, admin -> 200
    assert.equal(
      (await request(app).get("/api/v1/admin/users").set("Authorization", `Bearer ${modTok}`)).status,
      403
    );
    assert.equal(
      (await request(app).get("/api/v1/admin/users").set("Authorization", `Bearer ${adminTok}`)).status,
      200
    );
  });
});
