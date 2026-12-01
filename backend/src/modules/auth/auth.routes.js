import { Router } from "express";
import { authController } from "./auth.controller.js";
import { authValidation } from "./auth.validation.js";
import { validate } from "../../middleware/validation.js";
import { authenticate } from "../../middleware/authenticate.js";
import {
  loginLimiter,
  registerLimiter,
  refreshLimiter,
} from "../../middleware/rate-limiter.js";

const router = Router();

router.post(
  "/register",
  registerLimiter,
  validate({ body: authValidation.register.body }),
  authController.register
);

router.post(
  "/login",
  loginLimiter,
  validate({ body: authValidation.login.body }),
  authController.login
);

router.post("/refresh", refreshLimiter, authController.refresh);

router.post(
  "/logout",
  (req, res, next) => {
    if (req.headers.authorization) {
      return authenticate(req, res, () => next());
    }
    next();
  },
  authController.logout
);

router.get("/me", authenticate, authController.me);

export default router;
