import Stripe from "stripe";
import { env } from "./env.js";
import { AppError } from "../utils/AppError.js";

const defaultStripe = new Stripe(env.STRIPE_SECRET_KEY, {
  timeout: env.GATEWAY_TIMEOUT_MS,
  maxNetworkRetries: 1,
});

let activeStripe = defaultStripe;

export function getStripeClient() {
  return activeStripe;
}

export function setStripeClient(client) {
  activeStripe = client;
}

export function resetStripeClient() {
  activeStripe = defaultStripe;
}

export async function withGatewayTimeout(
  promiseFactory,
  timeoutMs = env.GATEWAY_TIMEOUT_MS,
  operationName = "gateway_request"
) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new AppError(
          `Payment gateway timed out during ${operationName} after ${timeoutMs}ms`,
          504,
          "GATEWAY_TIMEOUT"
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([promiseFactory(), timeoutPromise]);
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (
      err?.type === "StripeConnectionError" ||
      err?.code === "ETIMEDOUT" ||
      err?.code === "ECONNABORTED"
    ) {
      throw new AppError(
        `Payment gateway connection error during ${operationName}: ${err.message}`,
        504,
        "GATEWAY_TIMEOUT"
      );
    }
    throw new AppError(
      `Payment gateway error during ${operationName}: ${err?.message || "Unknown error"}`,
      502,
      "GATEWAY_ERROR"
    );
  } finally {
    clearTimeout(timer);
  }
}
