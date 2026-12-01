import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

process.env.NODE_ENV = "development";
process.env.APP_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.PORT = "5055";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/taskflow_load";
process.env.JWT_ACCESS_SECRET = "load_test_access_secret_at_least_32_characters_long";
process.env.JWT_REFRESH_SECRET = "load_test_refresh_secret_at_least_32_characters_long";
process.env.STRIPE_SECRET_KEY = "sk_test_load_placeholder";
process.env.STRIPE_PUBLISHABLE_KEY = "pk_test_load_placeholder";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_load_placeholder";

const requireFromBackend = createRequire(path.join(rootDir, "backend", "package.json"));
const mongoose = requireFromBackend("mongoose");
const { MongoMemoryServer } = requireFromBackend("mongodb-memory-server");
const app = (await import("../backend/src/app.js")).default;
const { User } = await import("../backend/src/modules/auth/user.model.js");

const cachedBin = path.join(os.homedir(), ".cache", "mongodb-binaries", "mongod-x64-win32-5.0.19.exe");
const mongoServer = await MongoMemoryServer.create(
  fs.existsSync(cachedBin) ? { binary: { systemBinary: cachedBin } } : undefined
);

await mongoose.connect(mongoServer.getUri());

// Seed one Pro user for steady-state 50-VU benchmark
await User.create({
  name: "Steady Bench User",
  email: "steady.bench@example.com",
  password: "LoadPassword123!",
  role: "user",
  plan: "pro",
});

const server = app.listen(5055, "127.0.0.1");
const scriptArg = process.argv[2] || "artillery.yml";
const scriptPath = path.join(__dirname, scriptArg);

console.log(`Load test target listening on http://127.0.0.1:5055 (script: ${scriptArg})`);

const artilleryEntry = path.join(rootDir, "node_modules", "artillery", "bin", "run");

const child = spawn(
  process.execPath,
  [artilleryEntry, "run", "--output", path.join(__dirname, "report.json"), scriptPath],
  {
    cwd: rootDir,
    env: { ...process.env, TARGET_URL: "http://127.0.0.1:5055" },
    stdio: "inherit",
  }
);

child.on("close", async (code) => {
  const metricsRes = await fetch("http://127.0.0.1:5055/metrics").then((r) => r.json()).catch(() => null);
  console.log("\n=== Server /metrics Snapshot After Load Test ===");
  console.log(JSON.stringify(metricsRes?.data || {}, null, 2));

  server.close(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
    process.exit(code ?? 0);
  });
});
