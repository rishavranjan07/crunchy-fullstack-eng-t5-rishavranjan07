import crypto from "node:crypto";
import { FeatureFlag } from "./featureFlag.model.js";

const DEFAULT_FLAGS = [
  {
    key: "sprint_templates",
    description: "One-click Sprint Starter Templates panel (50% user rollout)",
    rolloutPercentage: 50,
    enabled: true,
  },
];

export function computeUserBucket(userId, flagKey) {
  const digest = crypto
    .createHash("sha256")
    .update(`${flagKey}:${userId}`)
    .digest("hex");
  return parseInt(digest.slice(0, 8), 16) % 100;
}

export const featureFlagService = {
  async ensureDefaults() {
    for (const def of DEFAULT_FLAGS) {
      await FeatureFlag.updateOne(
        { key: def.key },
        { $setOnInsert: def },
        { upsert: true }
      );
    }
  },

  async listFlags() {
    await this.ensureDefaults();
    return FeatureFlag.find().sort({ key: 1 }).lean();
  },

  async evaluateForUser(userId) {
    const flags = await this.listFlags();
    const evaluated = {};

    for (const flag of flags) {
      if (!flag.enabled || flag.rolloutPercentage <= 0) {
        evaluated[flag.key] = false;
      } else if (flag.rolloutPercentage >= 100) {
        evaluated[flag.key] = true;
      } else {
        const bucket = computeUserBucket(String(userId), flag.key);
        evaluated[flag.key] = bucket < flag.rolloutPercentage;
      }
    }

    return evaluated;
  },

  async updateRollout(key, { rolloutPercentage, enabled }) {
    await this.ensureDefaults();
    const update = {};
    if (typeof rolloutPercentage === "number") update.rolloutPercentage = rolloutPercentage;
    if (typeof enabled === "boolean") update.enabled = enabled;

    return FeatureFlag.findOneAndUpdate(
      { key },
      { $set: update },
      { new: true }
    );
  },
};
