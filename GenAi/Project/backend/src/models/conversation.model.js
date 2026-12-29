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
    // Files attached to this chat. A document is in one chat at most.
    documents: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Document" }],
      default: []
    },
    // Set once a file is attached, and stays when it is deleted: replies may still repeat its text.
    hadFiles: {
      type: Boolean,
      default: false
    },
    // Set once web or document content enters the chat; memory can't be saved from then on.
    usedWebSearch: {
      type: Boolean,
      default: false
    },
    // Summaries of the oldest messages, oldest first, sent to the model in place of them.
    summaries: {
      type: [String],
      default: []
    },
    // Single summary used before `summaries`; moved into it by the next update.
    summary: {
      type: String,
      default: ""
    },
    // How many messages, counted from the oldest, the summaries cover.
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
// Find the chat a document is in.
conversationSchema.index({ documents: 1 });

/** @type {import("mongoose").Model<import("../types/conversation.js").Conversation>} */
export const ConversationModel = mongoose.model("Conversation", conversationSchema);
