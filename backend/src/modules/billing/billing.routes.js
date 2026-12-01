import { Router } from "express";
import { z } from "zod";
import { PLAN_CATALOG, PaymentOrder } from "./paymentOrder.model.js";
import { billingService } from "./billing.service.js";
import { authenticate } from "../../middleware/authenticate.js";
import { validate } from "../../middleware/validation.js";

const router = Router();
const objectIdRegex = /^[0-9a-fA-F]{24}$/;

router.get("/plans", (_req, res) => {
  res.status(200).json({ success: true, data: Object.values(PLAN_CATALOG) });
});

router.use(authenticate);

router.get("/orders", async (req, res, next) => {
  try {
    const orders = await PaymentOrder.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ success: true, data: orders });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/orders",
  validate({
    body: z
      .object({
        planId: z.enum(["pro_monthly", "pro_lifetime"]),
      })
      .strict("Client-supplied amount or currency is forbidden"),
  }),
  async (req, res, next) => {
    try {
      const order = await billingService.createOrder({
        userId: req.user._id,
        planId: req.body.planId,
      });
      res.status(201).json({ success: true, data: order });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/orders/:id/checkout",
  validate({ params: z.object({ id: z.string().regex(objectIdRegex, "Invalid order ID") }) }),
  async (req, res, next) => {
    try {
      const result = await billingService.createCheckoutSession({
        orderId: req.params.id,
        user: req.user,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/orders/:id/refund",
  validate({ params: z.object({ id: z.string().regex(objectIdRegex, "Invalid order ID") }) }),
  async (req, res, next) => {
    try {
      const result = await billingService.refundOrder({
        orderId: req.params.id,
        user: req.user,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
