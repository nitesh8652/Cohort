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
    // Set together once the message is embedded, for recall from other chats.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      select: false
    },
    embedding: {
      type: [Number],
      default: undefined,
      select: false
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },

);

// Fetch a conversation's messages in chronological order.
messageSchema.index({ conversation: 1, createdAt: 1 });

/** Atlas Vector Search index, created by `npm run setup:recall`. */
export const MESSAGE_VECTOR_INDEX = {
  name: "message_embeddings",
  type: "vectorSearch",
  definition: {
    fields: [
      { type: "vector", path: "embedding", numDimensions: 1536, similarity: "cosine" },
      { type: "filter", path: "user" },
      { type: "filter", path: "conversation" },
      { type: "filter", path: "createdAt" },
    ],
  },
};

/** @type {import("mongoose").Model<import("../types/conversation.js").Message>} */
export const MessageModel = mongoose.model("Message", messageSchema); 
