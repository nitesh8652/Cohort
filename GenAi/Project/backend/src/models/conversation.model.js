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
    // Set once web content enters the chat; memory can't be saved from then on.
    usedWebSearch: {
      type: Boolean,
      default: false
    },
    // Summary of the oldest messages, sent to the model in place of them.
    summary: {
      type: String,
      default: ""
    },
    // How many messages, counted from the oldest, `summary` covers.
    summarizedCount: {
      type: Number,
      default: 0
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
