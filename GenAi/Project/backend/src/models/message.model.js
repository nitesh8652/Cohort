import mongoose from "mongoose";
import { DOCUMENT_UNITS } from "./document.model.js";

export const MESSAGE_ROLES = ["user", "assistant", "tool"];

/** Part of a document cited in a reply; `number` is how the text refers to it, like [2]. */
const sourceSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true },
    document: { type: mongoose.Schema.Types.ObjectId, ref: "Document", required: true },
    fileName: { type: String, required: true },
    unit: { type: String, enum: DOCUMENT_UNITS, required: true },
    pageNumber: { type: Number, required: true },
    excerpt: { type: String, required: true },
  },
  { _id: false },
);

/** File sent with a user message. */
const messageFileSchema = new mongoose.Schema(
  {
    document: { type: mongoose.Schema.Types.ObjectId, ref: "Document", required: true },
    fileName: { type: String, required: true },
  },
  { _id: false },
);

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
    // Only on user messages sent with files.
    files: {
      type: [messageFileSchema],
      default: undefined
    },
    // Only on replies that cite documents.
    sources: {
      type: [sourceSchema],
      default: undefined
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
