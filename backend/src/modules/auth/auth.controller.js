import { authService } from "./auth.service.js";
import { featureFlagService } from "../flags/featureFlag.service.js";
import { env } from "../../config/env.js";

function cookieOptions() {
  const isProd = env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/api/v1/auth",
    maxAge: env.REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
  };
}

export const authController = {
  async register(req, res, next) {
    try {
      const result = await authService.register(req.body);
      res.cookie("refreshToken", result.rawRefreshToken, cookieOptions());
      res.status(201).json({
        success: true,
        data: {
          user: result.user,
          flags: result.flags,
          accessToken: result.accessToken,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  async login(req, res, next) {
    try {
      const result = await authService.login(req.body);
      res.cookie("refreshToken", result.rawRefreshToken, cookieOptions());
      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          flags: result.flags,
          accessToken: result.accessToken,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  async refresh(req, res, next) {
    try {
      const rawRefreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
      const result = await authService.refresh({ rawRefreshToken });
      res.cookie("refreshToken", result.rawRefreshToken, cookieOptions());
      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          flags: result.flags,
          accessToken: result.accessToken,
        },
      });
    } catch (err) {
      res.clearCookie("refreshToken", { ...cookieOptions(), maxAge: undefined });
      next(err);
    }
  },

  async logout(req, res, next) {
    try {
      const rawRefreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
      await authService.logout({
        rawRefreshToken,
        accessTokenPayload: req.tokenPayload,
      });
      res.clearCookie("refreshToken", { ...cookieOptions(), maxAge: undefined });
      res.status(200).json({ success: true, message: "Logged out successfully" });
    } catch (err) {
      res.clearCookie("refreshToken", { ...cookieOptions(), maxAge: undefined });
      next(err);
    }
  },

  async me(req, res, next) {
    try {
      const flags = await featureFlagService.evaluateForUser(req.user._id.toString());
      res.status(200).json({
        success: true,
        data: {
          user: {
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            role: req.user.role,
            plan: req.user.plan,
          },
          flags,
        },
      });
    } catch (err) {
      next(err);
    }
  },
};
