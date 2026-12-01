import mongoose from "mongoose";

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true, index: true },
    eventType: { type: String, required: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "PaymentOrder", default: null },
    status: {
      type: String,
      enum: ["processing", "processed", "ignored"],
      default: "processing",
      required: true,
    },
    deliveryCount: { type: Number, default: 1, required: true },
    outcome: { type: String, default: null },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const WebhookEvent = mongoose.model("WebhookEvent", webhookEventSchema);
