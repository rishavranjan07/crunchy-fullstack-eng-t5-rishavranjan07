import { Router } from "express";
import { z } from "zod";
import { Feedback } from "./feedback.model.js";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validation.js";

const router = Router();

const createFeedbackSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    stuckArea: z.string().trim().max(120).optional(),
    comment: z.string().trim().min(3).max(1000),
  })
  .strict();

router.use(authenticate);

// Any authenticated user/tester can submit feedback
router.post(
  "/",
  authorize("user", "moderator", "admin"),
  validate({ body: createFeedbackSchema }),
  async (req, res, next) => {
    try {
      const doc = await Feedback.create({
        ...req.body,
        userId: req.user._id,
      });
      res.status(201).json({ success: true, data: doc });
    } catch (err) {
      next(err);
    }
  }
);

// Only moderator & admin can view all tester feedback
router.get("/", authorize("moderator", "admin"), async (req, res, next) => {
  try {
    const items = await Feedback.find()
      .populate("userId", "name email plan")
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ success: true, count: items.length, data: items });
  } catch (err) {
    next(err);
  }
});

export default router;
