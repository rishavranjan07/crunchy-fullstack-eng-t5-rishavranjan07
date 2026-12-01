import { Router } from "express";
import { z } from "zod";
import { User } from "../auth/user.model.js";
import { featureFlagService } from "../flags/featureFlag.service.js";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validation.js";
import { AppError } from "../../utils/AppError.js";

const router = Router();
const objectIdRegex = /^[0-9a-fA-F]{24}$/;

router.use(authenticate, authorize("admin"));

router.get("/users", async (req, res, next) => {
  try {
    const users = await User.find().select("-password").sort({ createdAt: -1 }).lean();
    res.status(200).json({
      success: true,
      count: users.length,
      data: users.map((u) => ({
        ...u,
        isLocked: Boolean(u.lockUntil && new Date(u.lockUntil) > new Date()),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  "/users/:id/role",
  validate({
    params: z.object({ id: z.string().regex(objectIdRegex, "Invalid user ID") }),
    body: z.object({ role: z.enum(["user", "moderator", "admin"]) }).strict(),
  }),
  async (req, res, next) => {
    try {
      const user = await User.findByIdAndUpdate(
        req.params.id,
        { $set: { role: req.body.role } },
        { new: true }
      );
      if (!user) throw new AppError("User not found", 404, "USER_NOT_FOUND");
      res.status(200).json({ success: true, data: user });
    } catch (err) {
      next(err);
    }
  }
);

router.get("/flags", async (req, res, next) => {
  try {
    const flags = await featureFlagService.listFlags();
    res.status(200).json({ success: true, data: flags });
  } catch (err) {
    next(err);
  }
});

router.patch(
  "/flags/:key",
  validate({
    params: z.object({ key: z.string().min(1) }),
    body: z
      .object({
        rolloutPercentage: z.number().min(0).max(100).optional(),
        enabled: z.boolean().optional(),
      })
      .strict(),
  }),
  async (req, res, next) => {
    try {
      const updated = await featureFlagService.updateRollout(req.params.key, req.body);
      if (!updated) throw new AppError("Feature flag not found", 404, "NOT_FOUND");
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
