import { ConversationModel } from "../models/conversation.model.js";
import { MessageModel } from "../models/message.model.js";

/**
 * @typedef {import("../types/conversation.js").Message} Message
 * @typedef {import("../types/conversation.js").MessageRole} MessageRole
 * @typedef {string | import("mongoose").Types.ObjectId} Id
 */

/** Longest preview kept in `conversation.lastMessage`. */
const PREVIEW_LENGTH = 200;

/**
 * Add a message to a conversation and refresh the conversation's
 * `lastMessage` preview and `lastUpdated` timestamp.
 * @param {Id} conversationId Conversation id.
 * @param {MessageRole} role Who sent the message.
 * @param {string} content Message text.
 * @returns {Promise<import("mongoose").HydratedDocument<Message>>} The created message.
 */
export async function addMessage(conversationId, role, content) {
  const message = await MessageModel.create({ conversation: conversationId, role, content });
  await ConversationModel.updateOne(
    { _id: conversationId },
    { lastMessage: content.slice(0, PREVIEW_LENGTH) },
  ).exec();
  return message;
}

/**
 * Get a conversation's messages in chronological order.
 * @param {Id} conversationId Conversation id.
 * @param {{ limit?: number }} [options] Return at most the latest `limit` messages.
 * @returns {Promise<Message[]>} Plain message objects, oldest first.
 */
export async function getMessagesByConversation(conversationId, { limit } = {}) {
  if (!limit) {
    return MessageModel.find({ conversation: conversationId }).sort({ createdAt: 1 }).lean().exec();
  }
  const latest = await MessageModel.find({ conversation: conversationId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean()
    .exec();
  return latest.reverse();
}
