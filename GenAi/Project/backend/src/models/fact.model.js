import mongoose from "mongoose";

/** Longest fact in characters. The memory page enforces the same limit. */
export const MAX_FACT_LENGTH = 300;

/** Most facts for each user, as all of them are sent with every message. */
export const MAX_FACTS = 100;

/** Earlier versions kept of a fact. */
export const MAX_HISTORY = 5;

/** How long a fact removed by the model can be restored. */
export const RESTORE_DAYS = 30;

/** A text with where it came from. `conversation` is empty for what the user typed and for memory from before facts. */
const version = {
  text: { type: String, required: true, trim: true, maxlength: MAX_FACT_LENGTH },
  savedAt: { type: Date, required: true },
  savedBy: { type: String, enum: ["assistant", "user"], required: true },
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", default: null },
};

/** One thing remembered about a user, with the versions it replaced, oldest first. */
export const factSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  ...version,
  history: { type: [new mongoose.Schema(version, { _id: false })], default: [] },
  // Set when the model removes a fact. What the user deletes is gone at once.
  removedAt: { type: Date, default: null },
});

factSchema.index({ user: 1, removedAt: 1 });
// MongoDB deletes removed facts by itself; it skips those where the date is null.
factSchema.index({ removedAt: 1 }, { expireAfterSeconds: RESTORE_DAYS * 24 * 60 * 60 });

/** @type {import("mongoose").Model<import("../types/fact.js").Fact>} */
export const FactModel = mongoose.model("Fact", factSchema);
