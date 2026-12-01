import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "../logger.js";

export async function connectDB() {
  try {
    await mongoose.connect(env.MONGODB_URI);
    logger.info("MongoDB connected successfully");
  } catch (error) {
    logger.fatal({ err: error }, "MongoDB connection failed");
    throw error;
  }
}

export async function disconnectDB() {
  try {
    await mongoose.disconnect();
    logger.info("MongoDB disconnected successfully");
  } catch (error) {
    logger.error({ err: error }, "Error disconnecting from MongoDB");
  }
}

export function isDBReady() {
  return mongoose.connection.readyState === 1;
}
