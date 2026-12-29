import mongoose from "mongoose";

/** How much one user has used one chat model on one day. */
export const usageSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  model: { type: String, required: true },
  day: { type: String, required: true }, // "2026-12-29"
  used: { type: Number, default: 0 }, // tokens or messages, as the model's limit is set
  expiresAt: { type: Date, required: true },
});

usageSchema.index({ user: 1, day: 1, model: 1 }, { unique: true });
// MongoDB deletes old days by itself.
usageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const UsageModel = mongoose.model("Usage", usageSchema);
