import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  timestamp: pino.stdTimeFunctions.isoTime,
  base: {
    service: "taskflow-pro-backend",
    env: process.env.APP_ENV || "local",
    sha: process.env.GIT_SHA || "local-dev",
  },
});
