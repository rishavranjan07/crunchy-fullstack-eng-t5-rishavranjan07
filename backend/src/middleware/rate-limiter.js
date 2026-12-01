import rateLimit from "express-rate-limit";

function createLimiter({ windowMs, max, message, code }) {
  return rateLimit({
    windowMs,
    max,
    skip: () => process.env.NODE_ENV === "test" || process.env.DISABLE_RATE_LIMIT === "true",
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: { code, message },
        requestId: req.id ?? null,
      });
    },
  });
}

export const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many login attempts. Please try again in 15 minutes.",
  code: "LOGIN_RATE_LIMIT_EXCEEDED",
});

export const registerLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: "Too many accounts created from this IP. Please try again later.",
  code: "REGISTER_RATE_LIMIT_EXCEEDED",
});

export const refreshLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many token refresh requests.",
  code: "REFRESH_RATE_LIMIT_EXCEEDED",
});
