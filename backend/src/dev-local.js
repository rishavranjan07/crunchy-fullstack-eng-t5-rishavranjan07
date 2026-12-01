import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./logger.js";

async function startLocalDev() {
  const cachedBinary = path.join(
    os.homedir(),
    ".cache",
    "mongodb-binaries",
    "mongod-x64-win32-5.0.19.exe"
  );

  const mongoServer = await MongoMemoryServer.create(
    fs.existsSync(cachedBinary) ? { binary: { systemBinary: cachedBinary } } : undefined
  );

  await mongoose.connect(mongoServer.getUri());
  logger.info("Local in-memory MongoDB connected for TaskFlow Pro");

  const server = app.listen(env.PORT, "0.0.0.0", () => {
    logger.info(
      { port: env.PORT, url: `http://localhost:${env.PORT}` },
      `TaskFlow Pro dev server ready at http://localhost:${env.PORT}`
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await mongoose.disconnect();
      await mongoServer.stop();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startLocalDev().catch((err) => {
  logger.fatal({ err }, "Failed to start local dev server");
  process.exit(1);
});
