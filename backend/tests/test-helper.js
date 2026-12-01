process.env.NODE_ENV = "test";
process.env.APP_ENV = "test";
process.env.LOG_LEVEL = "silent";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import { User } from "../src/modules/auth/user.model.js";
import { RefreshToken } from "../src/modules/auth/refreshToken.model.js";
import { BlacklistedToken } from "../src/modules/auth/blacklistedToken.model.js";
import { Task } from "../src/modules/tasks/task.model.js";
import { PaymentOrder } from "../src/modules/billing/paymentOrder.model.js";
import { WebhookEvent } from "../src/modules/billing/webhookEvent.model.js";
import { FeatureFlag } from "../src/modules/flags/featureFlag.model.js";
import { Feedback } from "../src/modules/feedback/feedback.model.js";
import { resetStripeClient } from "../src/config/stripe.js";

let mongoServer = null;

function resolveBinary() {
  const cached = path.join(
    os.homedir(),
    ".cache",
    "mongodb-binaries",
    "mongod-x64-win32-5.0.19.exe"
  );
  return fs.existsSync(cached) ? { systemBinary: cached } : undefined;
}

export async function initTestDB() {
  if (mongoose.connection.readyState !== 0) return;

  if (process.env.MONGODB_URI && process.env.MONGODB_URI.includes("taskflow_ci")) {
    await mongoose.connect(process.env.MONGODB_URI);
  } else {
    const binary = resolveBinary();
    mongoServer = await MongoMemoryServer.create(binary ? { binary } : undefined);
    await mongoose.connect(mongoServer.getUri());
  }

  await cleanCollections();
}

export async function cleanCollections() {
  resetStripeClient();
  if (mongoose.connection.readyState === 1) {
    await Promise.all([
      User.deleteMany({}),
      RefreshToken.deleteMany({}),
      BlacklistedToken.deleteMany({}),
      Task.deleteMany({}),
      PaymentOrder.deleteMany({}),
      WebhookEvent.deleteMany({}),
      FeatureFlag.deleteMany({}),
      Feedback.deleteMany({}),
    ]);
  }
}

export async function closeTestDB() {
  await cleanCollections();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}
