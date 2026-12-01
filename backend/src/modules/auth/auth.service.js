import bcrypt from "bcrypt";
import { User } from "./user.model.js";
import { RefreshToken, hashToken } from "./refreshToken.model.js";
import { tokenService } from "./token.service.js";
import { featureFlagService } from "../flags/featureFlag.service.js";
import { AppError } from "../../utils/AppError.js";
import { logger } from "../../logger.js";

const DUMMY_HASH = "$2b$12$6/X/zY6W3oR1pL9s4qKWeOGH5wM1z0nOaVj8V2d7eL4sS6cT8yQum";

function serializeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    plan: user.plan,
  };
}

export const authService = {
  async register({ name, email, password }) {
    const existing = await User.findOne({ email }).lean();
    if (existing) {
      throw new AppError("User with this email already exists", 409, "EMAIL_ALREADY_EXISTS");
    }

    const user = await User.create({
      name,
      email,
      password,
      role: "user",
      plan: "free",
    });

    const { rawToken: rawRefreshToken } = await RefreshToken.createToken({ userId: user._id });
    const { token: accessToken } = tokenService.generateAccessToken(user);
    const flags = await featureFlagService.evaluateForUser(user._id.toString());

    return {
      user: serializeUser(user),
      flags,
      accessToken,
      rawRefreshToken,
    };
  },

  async login({ email, password }) {
    const user = await User.findOne({ email }).select("+password");

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }

    if (user.isLocked()) {
      const remainingMinutes = Math.max(
        1,
        Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000)
      );
      throw new AppError(
        `Account locked due to failed attempts. Try again in ${remainingMinutes} minute(s).`,
        429,
        "ACCOUNT_LOCKED"
      );
    }

    const valid = await user.comparePassword(password);
    if (!valid) {
      await user.incrementLoginAttempts();
      throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }

    await user.resetLoginAttempts();

    const { rawToken: rawRefreshToken } = await RefreshToken.createToken({ userId: user._id });
    const { token: accessToken } = tokenService.generateAccessToken(user);
    const flags = await featureFlagService.evaluateForUser(user._id.toString());

    return {
      user: serializeUser(user),
      flags,
      accessToken,
      rawRefreshToken,
    };
  },

  async refresh({ rawRefreshToken }) {
    if (!rawRefreshToken) {
      throw new AppError("Refresh token is required", 401, "UNAUTHORIZED");
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await RefreshToken.findOne({ tokenHash });

    if (!stored) {
      throw new AppError("Invalid refresh token", 401, "INVALID_REFRESH_TOKEN");
    }

    if (stored.isRevoked) {
      logger.error({ userId: stored.userId }, "Refresh token reuse detected! Revoking all tokens.");
      await RefreshToken.updateMany({ userId: stored.userId }, { isRevoked: true });
      throw new AppError(
        "Compromised session detected: refresh token reuse. All sessions invalidated.",
        403,
        "TOKEN_REUSE_DETECTED"
      );
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      stored.isRevoked = true;
      await stored.save();
      throw new AppError("Refresh token expired", 401, "REFRESH_TOKEN_EXPIRED");
    }

    const user = await User.findById(stored.userId);
    if (!user) {
      throw new AppError("User not found", 401, "USER_NOT_FOUND");
    }

    const { rawToken: newRawRefreshToken, doc: newDoc } = await RefreshToken.createToken({
      userId: user._id,
      familyId: stored.familyId,
    });

    stored.isRevoked = true;
    stored.replacedByTokenHash = newDoc.tokenHash;
    await stored.save();

    const { token: accessToken } = tokenService.generateAccessToken(user);
    const flags = await featureFlagService.evaluateForUser(user._id.toString());

    return {
      user: serializeUser(user),
      flags,
      accessToken,
      rawRefreshToken: newRawRefreshToken,
    };
  },

  async logout({ rawRefreshToken, accessTokenPayload }) {
    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      await RefreshToken.findOneAndUpdate({ tokenHash }, { isRevoked: true });
    }

    if (accessTokenPayload?.jti) {
      await tokenService.blacklistToken(
        accessTokenPayload.jti,
        accessTokenPayload.sub,
        new Date(accessTokenPayload.exp * 1000),
        "logout"
      );
    }

    return { success: true };
  },
};
