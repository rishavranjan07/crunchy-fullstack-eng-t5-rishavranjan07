import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { BlacklistedToken } from "./blacklistedToken.model.js";

export const tokenService = {
  generateAccessToken(user) {
    const jti = crypto.randomUUID();
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      plan: user.plan,
      jti,
    };

    const token = jwt.sign(payload, env.JWT_ACCESS_SECRET, {
      expiresIn: env.ACCESS_TOKEN_EXPIRES_IN,
      algorithm: "HS256",
    });

    const decoded = jwt.decode(token);
    return {
      token,
      jti,
      expiresAt: new Date(decoded.exp * 1000),
    };
  },

  verifyAccessToken(token) {
    return jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
  },

  async isBlacklisted(jti) {
    if (!jti) return false;
    const found = await BlacklistedToken.findOne({ jti }).lean();
    return Boolean(found);
  },

  async blacklistToken(jti, userId, expiresAt, reason = "logout") {
    if (!jti) return;
    try {
      await BlacklistedToken.create({
        jti,
        userId,
        expiresAt: expiresAt || new Date(Date.now() + 15 * 60 * 1000),
        reason,
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  },
};
