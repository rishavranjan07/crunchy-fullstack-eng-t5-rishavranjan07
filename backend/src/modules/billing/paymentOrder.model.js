import mongoose from "mongoose";
import { AppError } from "../../utils/AppError.js";

export const PAYMENT_STATES = Object.freeze({
  CREATED: "created",
  PENDING: "pending",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
});

export const ALLOWED_TRANSITIONS = Object.freeze({
  [PAYMENT_STATES.CREATED]: [PAYMENT_STATES.PENDING, PAYMENT_STATES.FAILED],
  [PAYMENT_STATES.PENDING]: [PAYMENT_STATES.PAID, PAYMENT_STATES.FAILED],
  [PAYMENT_STATES.PAID]: [PAYMENT_STATES.REFUNDED],
  [PAYMENT_STATES.FAILED]: [],
  [PAYMENT_STATES.REFUNDED]: [],
});

export const PLAN_CATALOG = Object.freeze({
  pro_monthly: {
    id: "pro_monthly",
    name: "TaskFlow Pro (Monthly Pass)",
    unitAmount: 900, // $9.00
    currency: "usd",
  },
  pro_lifetime: {
    id: "pro_lifetime",
    name: "TaskFlow Pro (Lifetime Access)",
    unitAmount: 2900, // $29.00
    currency: "usd",
  },
});

export function assertLegalTransition(fromState, toState) {
  const allowed = ALLOWED_TRANSITIONS[fromState] || [];
  if (!allowed.includes(toState)) {
    throw new AppError(
      `Illegal payment state transition from '${fromState}' to '${toState}'`,
      409,
      "INVALID_STATE_TRANSITION"
    );
  }
}

export function getAllowedFromStates(toState) {
  return Object.entries(ALLOWED_TRANSITIONS)
    .filter(([, targets]) => targets.includes(toState))
    .map(([from]) => from);
}

const paymentOrderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    planId: {
      type: String,
      enum: Object.keys(PLAN_CATALOG),
      required: true,
    },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: "usd" },
    status: {
      type: String,
      enum: Object.values(PAYMENT_STATES),
      default: PAYMENT_STATES.CREATED,
      required: true,
    },
    stripeSessionId: { type: String, default: null, index: true },
    stripePaymentIntentId: { type: String, default: null, index: true },
    stripeRefundId: { type: String, default: null },
    checkoutUrl: { type: String, default: null },
    stateChangeCount: { type: Number, default: 1, required: true },
  },
  { timestamps: true }
);

export const PaymentOrder = mongoose.model("PaymentOrder", paymentOrderSchema);
