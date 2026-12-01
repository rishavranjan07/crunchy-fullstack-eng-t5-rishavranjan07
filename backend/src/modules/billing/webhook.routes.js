import { Router } from "express";
import express from "express";
import { billingService } from "./billing.service.js";

const router = Router();

router.post(
  "/stripe",
  express.raw({ type: "application/json" }),
  async (req, res, next) => {
    try {
      const result = await billingService.processWebhook(
        req.body,
        req.headers["stripe-signature"]
      );
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
