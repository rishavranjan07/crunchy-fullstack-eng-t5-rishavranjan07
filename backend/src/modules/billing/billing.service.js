import {
  PLAN_CATALOG,
  PAYMENT_STATES,
  PaymentOrder,
  assertLegalTransition,
  getAllowedFromStates,
} from "./paymentOrder.model.js";
import { WebhookEvent } from "./webhookEvent.model.js";
import { User } from "../auth/user.model.js";
import { getStripeClient, withGatewayTimeout } from "../../config/stripe.js";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";
import { logger } from "../../logger.js";

export const billingService = {
  async createOrder({ userId, planId }) {
    const plan = PLAN_CATALOG[planId];
    if (!plan) {
      throw new AppError(`Unknown planId '${planId}'`, 400, "INVALID_PLAN");
    }

    return PaymentOrder.create({
      userId,
      planId: plan.id,
      amount: plan.unitAmount,
      currency: plan.currency,
      status: PAYMENT_STATES.CREATED,
    });
  },

  async transitionOrder(orderId, toState, updates = {}) {
    const current = await PaymentOrder.findById(orderId);
    if (!current) throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
    assertLegalTransition(current.status, toState);

    const updated = await PaymentOrder.findOneAndUpdate(
      { _id: orderId, status: { $in: getAllowedFromStates(toState) } },
      { $set: { status: toState, ...updates }, $inc: { stateChangeCount: 1 } },
      { new: true }
    );

    if (!updated) {
      throw new AppError(
        `Concurrent state conflict transitioning to '${toState}'`,
        409,
        "INVALID_STATE_TRANSITION"
      );
    }

    return updated;
  },

  async createCheckoutSession({ orderId, user }) {
    const order = await PaymentOrder.findById(orderId);
    if (!order) throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
    if (order.userId.toString() !== user._id.toString()) {
      throw new AppError("Forbidden: not your order", 403, "FORBIDDEN");
    }

    if (order.status === PAYMENT_STATES.PENDING && order.checkoutUrl) {
      return { order, checkoutUrl: order.checkoutUrl, sessionId: order.stripeSessionId };
    }

    assertLegalTransition(order.status, PAYMENT_STATES.PENDING);

    const plan = PLAN_CATALOG[order.planId];
    const stripe = getStripeClient();

    const session = await withGatewayTimeout(
      () =>
        stripe.checkout.sessions.create(
          {
            mode: "payment",
            customer_email: user.email,
            line_items: [
              {
                price_data: {
                  currency: order.currency,
                  product_data: { name: plan.name },
                  unit_amount: order.amount,
                },
                quantity: 1,
              },
            ],
            metadata: {
              orderId: order._id.toString(),
              userId: user._id.toString(),
            },
            payment_intent_data: {
              metadata: {
                orderId: order._id.toString(),
                userId: user._id.toString(),
              },
            },
            success_url: `${env.APP_BASE_URL}/?billing=success&order_id=${order._id.toString()}`,
            cancel_url: `${env.APP_BASE_URL}/?billing=cancelled&order_id=${order._id.toString()}`,
          },
          { idempotencyKey: `checkout_${order._id.toString()}` }
        ),
      env.GATEWAY_TIMEOUT_MS,
      "create_checkout_session"
    );

    const updated = await this.transitionOrder(order._id, PAYMENT_STATES.PENDING, {
      stripeSessionId: session.id,
      stripePaymentIntentId:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id || null,
      checkoutUrl: session.url,
    });

    return { order: updated, checkoutUrl: session.url, sessionId: session.id };
  },

  async refundOrder({ orderId, user }) {
    const order = await PaymentOrder.findById(orderId);
    if (!order) throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");

    if (
      user.role !== "admin" &&
      order.userId.toString() !== user._id.toString()
    ) {
      throw new AppError("Forbidden", 403, "FORBIDDEN");
    }

    assertLegalTransition(order.status, PAYMENT_STATES.REFUNDED);

    if (!order.stripePaymentIntentId) {
      throw new AppError("Missing PaymentIntent ID", 400, "MISSING_PAYMENT_INTENT");
    }

    const stripe = getStripeClient();
    const refund = await withGatewayTimeout(
      () =>
        stripe.refunds.create(
          {
            payment_intent: order.stripePaymentIntentId,
            metadata: { orderId: order._id.toString() },
          },
          { idempotencyKey: `refund_${order._id.toString()}` }
        ),
      env.GATEWAY_TIMEOUT_MS,
      "create_refund"
    );

    const updated = await this.transitionOrder(order._id, PAYMENT_STATES.REFUNDED, {
      stripeRefundId: refund.id,
    });

    await User.findByIdAndUpdate(order.userId, { $set: { plan: "free" } });
    return { order: updated, refundId: refund.id };
  },

  async processWebhook(rawBody, signatureHeader) {
    if (!signatureHeader) {
      throw new AppError("Missing Stripe-Signature header", 400, "MISSING_WEBHOOK_SIGNATURE");
    }

    const stripe = getStripeClient();
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signatureHeader,
        env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      throw new AppError(
        `Webhook signature verification failed: ${err.message}`,
        400,
        "INVALID_WEBHOOK_SIGNATURE"
      );
    }

    let record;
    try {
      record = await WebhookEvent.create({
        eventId: event.id,
        eventType: event.type,
        status: "processing",
      });
    } catch (err) {
      if (err.code === 11000) {
        const existing = await WebhookEvent.findOneAndUpdate(
          { eventId: event.id },
          { $inc: { deliveryCount: 1 } },
          { new: true }
        );
        return {
          received: true,
          duplicate: true,
          stateChanged: false,
          deliveryCount: existing?.deliveryCount ?? 2,
          outcome: "duplicate_ignored",
        };
      }
      throw err;
    }

    try {
      const obj = event.data?.object;
      const orderId = obj?.metadata?.orderId;
      const order = orderId
        ? await PaymentOrder.findById(orderId)
        : await PaymentOrder.findOne({ stripeSessionId: obj?.id });

      if (!order) {
        record.status = "ignored";
        record.outcome = "order_not_found";
        record.processedAt = new Date();
        await record.save();
        return { received: true, duplicate: false, stateChanged: false, outcome: "order_not_found" };
      }

      record.orderId = order._id;
      let stateChanged = false;
      let outcome = "ignored";

      if (event.type === "checkout.session.completed") {
        if (order.status === PAYMENT_STATES.PAID) {
          outcome = "already_paid";
        } else {
          if (order.status === PAYMENT_STATES.CREATED) {
            await this.transitionOrder(order._id, PAYMENT_STATES.PENDING, {
              stripeSessionId: order.stripeSessionId || obj.id,
            });
          }
          const piId =
            typeof obj.payment_intent === "string"
              ? obj.payment_intent
              : obj.payment_intent?.id || order.stripePaymentIntentId;
          await this.transitionOrder(order._id, PAYMENT_STATES.PAID, {
            stripeSessionId: order.stripeSessionId || obj.id,
            stripePaymentIntentId: piId,
          });
          await User.findByIdAndUpdate(order.userId, { $set: { plan: "pro" } });
          stateChanged = true;
          outcome = "upgraded_to_pro";
        }
      } else if (
        event.type === "checkout.session.expired" ||
        event.type === "payment_intent.payment_failed"
      ) {
        if (order.status === PAYMENT_STATES.PENDING || order.status === PAYMENT_STATES.CREATED) {
          await this.transitionOrder(order._id, PAYMENT_STATES.FAILED);
          stateChanged = true;
          outcome = "marked_failed";
        }
      } else if (event.type === "charge.refunded") {
        if (order.status === PAYMENT_STATES.PAID) {
          await this.transitionOrder(order._id, PAYMENT_STATES.REFUNDED);
          await User.findByIdAndUpdate(order.userId, { $set: { plan: "free" } });
          stateChanged = true;
          outcome = "marked_refunded";
        } else if (order.status === PAYMENT_STATES.REFUNDED) {
          outcome = "already_refunded";
        }
      }

      record.status = stateChanged ? "processed" : "ignored";
      record.outcome = outcome;
      record.processedAt = new Date();
      await record.save();

      logger.info({ eventId: event.id, outcome, orderId: order._id }, "Processed Stripe webhook");
      return { received: true, duplicate: false, stateChanged, outcome };
    } catch (err) {
      await WebhookEvent.deleteOne({ _id: record._id }).catch(() => {});
      throw err;
    }
  },
};
