import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_ENV: z.enum(["local", "staging", "production", "test"]).default("local"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  APP_VERSION: z.string().default("1.0.0"),
  GIT_SHA: z.string().default("local-dev"),
  APP_BASE_URL: z.string().url().default("http://localhost:5173"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/taskflow_pro"),

  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  ACCESS_TOKEN_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).default(7),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(16).default(12),
  MAX_LOGIN_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  LOCKOUT_DURATION_MINUTES: z.coerce.number().int().min(1).default(15),

  STRIPE_SECRET_KEY: z
    .string()
    .min(1)
    .refine(
      (v) => !v.startsWith("sk_live_") && !v.startsWith("rk_live_"),
      "Live Stripe secret keys are forbidden"
    ),
  STRIPE_PUBLISHABLE_KEY: z
    .string()
    .min(1)
    .refine((v) => !v.startsWith("pk_live_"), "Live Stripe publishable keys are forbidden"),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  GATEWAY_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),

  ERROR_RATE_THRESHOLD_PCT: z.coerce.number().min(0.1).max(100).default(5),
  ERROR_RATE_MIN_REQUESTS: z.coerce.number().int().min(1).default(10),
  ALERT_WEBHOOK_URL: z.string().optional().default(""),
  SIMULATE_UNHEALTHY: z
    .string()
    .transform((v) => v === "true")
    .default("false"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const issue of parsed.error.issues) {
    console.error(`- ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
