import { Router } from "express";
import { z } from "zod";
import { Task } from "./task.model.js";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validation.js";
import { AppError } from "../../utils/AppError.js";

const router = Router();
const FREE_PLAN_TASK_LIMIT = 3;
const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createTaskSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).optional(),
    status: z.enum(["pending", "in-progress", "completed"]).optional(),
    priority: z.enum(["low", "medium", "high"]).optional(),
  })
  .strict();

const updateTaskSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    status: z.enum(["pending", "in-progress", "completed"]).optional(),
    priority: z.enum(["low", "medium", "high"]).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Update body cannot be empty");

const idParam = z.object({ id: z.string().regex(objectIdRegex, "Invalid task ID") });

router.use(authenticate);

router.get("/", authorize("user", "moderator", "admin"), async (req, res, next) => {
  try {
    const filter = req.user.role === "user" ? { createdBy: req.user._id } : {};
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.priority) filter.priority = String(req.query.priority);

    const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || "50"), 10) || 50));
    const skip = (page - 1) * limit;

    const [tasks, totalCount] = await Promise.all([
      Task.find(filter)
        .populate("createdBy", "name email role plan")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Task.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      count: tasks.length,
      totalCount,
      page,
      limit: req.user.plan === "free" ? FREE_PLAN_TASK_LIMIT : null,
      data: tasks,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/",
  authorize("user", "moderator", "admin"),
  validate({ body: createTaskSchema }),
  async (req, res, next) => {
    try {
      if (req.user.plan === "free") {
        const existingCount = await Task.countDocuments({ createdBy: req.user._id });
        if (existingCount >= FREE_PLAN_TASK_LIMIT) {
          throw new AppError(
            `Free plan allows up to ${FREE_PLAN_TASK_LIMIT} tasks. Upgrade to Pro to create unlimited tasks.`,
            403,
            "PLAN_LIMIT_REACHED"
          );
        }
      }

      const task = await Task.create({
        ...req.body,
        createdBy: req.user._id,
      });

      res.status(201).json({
        success: true,
        data: task,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  authorize("user", "moderator", "admin"),
  validate({ params: idParam, body: updateTaskSchema }),
  async (req, res, next) => {
    try {
      const task = await Task.findById(req.params.id);
      if (!task) throw new AppError("Task not found", 404, "TASK_NOT_FOUND");

      if (
        req.user.role === "user" &&
        task.createdBy.toString() !== req.user._id.toString()
      ) {
        throw new AppError("Forbidden: you can only edit your own tasks", 403, "FORBIDDEN");
      }

      Object.assign(task, req.body);
      await task.save();

      res.status(200).json({ success: true, data: task });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  authorize("user", "moderator", "admin"),
  validate({ params: idParam }),
  async (req, res, next) => {
    try {
      const task = await Task.findById(req.params.id);
      if (!task) throw new AppError("Task not found", 404, "TASK_NOT_FOUND");

      if (
        req.user.role === "user" &&
        task.createdBy.toString() !== req.user._id.toString()
      ) {
        throw new AppError("Forbidden: you can only delete your own tasks", 403, "FORBIDDEN");
      }

      await task.deleteOne();
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);

export default router;
