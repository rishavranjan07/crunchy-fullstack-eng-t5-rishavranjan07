import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";

import { env } from "./config/env.js";
import { isDBReady } from "./config/db.js";
import { logger } from "./logger.js";
import { metrics } from "./utils/metrics.js";
import { AppError } from "./utils/AppError.js";
import { errorHandler } from "./middleware/error-handler.js";

import authRoutes from "./modules/auth/auth.routes.js";
import taskRoutes from "./modules/tasks/task.routes.js";
import billingRoutes from "./modules/billing/billing.routes.js";
import webhookRoutes from "./modules/billing/webhook.routes.js";
import feedbackRoutes from "./modules/feedback/feedback.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";

let forcedUnhealthy = env.SIMULATE_UNHEALTHY;

export function setForcedUnhealthy(flag) {
  forcedUnhealthy = Boolean(flag);
}

const app = express();

app.use(
  cors({
    origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN.split(","),
    credentials: true,
  })
);

app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const requestId = randomUUID();
      res.setHeader("X-Request-ID", requestId);
      return requestId;
    },
  })
);

app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    metrics.recordRequest({
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
});

// Mount raw-body Stripe webhook route BEFORE express.json()
app.use("/api/v1/webhooks", webhookRoutes);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    service: "taskflow-pro-backend",
    environment: env.APP_ENV,
    version: env.APP_VERSION,
    gitSha: env.GIT_SHA,
  });
});

app.get("/health", (req, res) => {
  if (forcedUnhealthy) {
    return res.status(503).json({
      success: false,
      status: "unhealthy",
      environment: env.APP_ENV,
      gitSha: env.GIT_SHA,
    });
  }
  return res.status(200).json({
    success: true,
    status: "healthy",
    uptimeSeconds: Math.floor(process.uptime()),
    environment: env.APP_ENV,
    version: env.APP_VERSION,
    gitSha: env.GIT_SHA,
  });
});

app.get("/ready", (req, res) => {
  const dbReady = isDBReady();
  if (!dbReady || forcedUnhealthy) {
    return res.status(503).json({
      success: false,
      status: "not_ready",
      checks: {
        database: dbReady ? "connected" : "disconnected",
        container: forcedUnhealthy ? "unhealthy" : "healthy",
      },
    });
  }
  return res.status(200).json({
    success: true,
    status: "ready",
    checks: { database: "connected", container: "healthy" },
  });
});

app.get("/metrics", (req, res) => {
  res.status(200).json({
    success: true,
    data: metrics.getSnapshot(),
  });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/tasks", taskRoutes);
app.use("/api/v1/billing", billingRoutes);
app.use("/api/v1/feedback", feedbackRoutes);
app.use("/api/v1/admin", adminRoutes);

app.use((req, res, next) => {
  next(new AppError(`Cannot ${req.method} ${req.originalUrl}`, 404, "NOT_FOUND"));
});

app.use(errorHandler);

export default app;
