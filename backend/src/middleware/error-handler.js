import { AppError } from "../utils/AppError.js";
import { logger } from "../logger.js";

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const isOperational = err instanceof AppError;
  const statusCode = isOperational ? err.statusCode : 500;
  const code = isOperational ? err.code : "INTERNAL_ERROR";
  const message =
    statusCode === 500 && !isOperational ? "Internal server error" : err.message;

  const logPayload = {
    err,
    statusCode,
    code,
    path: req.originalUrl,
    method: req.method,
  };

  if (statusCode >= 500) {
    req.log?.error(logPayload, "Server error");
    if (!req.log) logger.error(logPayload, "Server error");
  } else {
    req.log?.warn(logPayload, "Client error");
    if (!req.log) logger.warn(logPayload, "Client error");
  }

  const response = {
    success: false,
    error: { code, message },
    requestId: req.id ?? null,
  };

  if (isOperational && err.details) {
    response.error.details = err.details;
  }

  return res.status(statusCode).json(response);
}
