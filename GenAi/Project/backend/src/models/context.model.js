import mongoose from "mongoose";

/**
 * A user's memory from before facts: one text. It is no longer written, only
 * turned into facts once; the text itself is kept.
 */
const contextSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    context: { type: String, default: "" },
    movedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const Context = mongoose.model("Context", contextSchema);
export default Context;
