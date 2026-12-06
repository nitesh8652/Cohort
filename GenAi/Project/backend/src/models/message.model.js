import mongoose from "mongoose";

export const MESSAGE_ROLES = ["user", "assistant", "tool"];

/**
 * Message schema. Each message belongs to a conversation; only `createdAt`
 * is tracked since messages are immutable.
 */
export const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: MESSAGE_ROLES,
      required: true
    },
    content: {
      type: String,
      required: true
    },
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },

);

// Fetch a conversation's messages in chronological order.
messageSchema.index({ conversation: 1, createdAt: 1 });

/** @type {import("mongoose").Model<import("../types/conversation.js").Message>} */
export const MessageModel = mongoose.model("Message", messageSchema); 
