import mongoose from "mongoose";
import crypto from "node:crypto";
import { env } from "../../config/env.js";

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    familyId: {
      type: String,
      required: true,
      index: true,
    },
    isRevoked: {
      type: Boolean,
      default: false,
      required: true,
    },
    replacedByTokenHash: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true }
);

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateRawRefreshToken() {
  return crypto.randomBytes(40).toString("hex");
}

refreshTokenSchema.statics.createToken = async function ({ userId, familyId = null }) {
  const rawToken = generateRawRefreshToken();
  const tokenHash = hashToken(rawToken);
  const resolvedFamilyId = familyId || crypto.randomUUID();
  const expiresAt = new Date(
    Date.now() + env.REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000
  );

  const doc = await this.create({
    tokenHash,
    userId,
    familyId: resolvedFamilyId,
    expiresAt,
  });

  return { rawToken, doc };
};

export const RefreshToken = mongoose.model("RefreshToken", refreshTokenSchema);
