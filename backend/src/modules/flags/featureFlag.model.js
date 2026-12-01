import mongoose from "mongoose";

const featureFlagSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
    },
    rolloutPercentage: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      default: 50,
    },
    enabled: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  { timestamps: true }
);

export const FeatureFlag = mongoose.model("FeatureFlag", featureFlagSchema);
