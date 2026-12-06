import mongoose from "mongoose";

/**
 * Conversation schema. `createdAt` and `lastUpdated` are managed by Mongoose
 * timestamps; `lastMessage` holds a preview of the most recent message.
 */
export const conversationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    title: {
      type: String,
      trim: true,
      default: "New conversation"
    },
    lastMessage: {
      type: String,
      default: ""
    },
  },
  {
    timestamps: {
      createdAt: "createdAt",
      updatedAt: "lastUpdated"
    }
  },
);

// List a user's conversations, most recently active first.
conversationSchema.index({ user: 1, lastUpdated: -1 });

/** @type {import("mongoose").Model<import("../types/conversation.js").Conversation>} */
export const ConversationModel = mongoose.model("Conversation", conversationSchema);
