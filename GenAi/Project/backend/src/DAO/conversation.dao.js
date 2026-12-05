import { ConversationModel } from "../models/conversation.model.js";
import { MessageModel } from "../models/message.model.js";

/**
 * @typedef {import("../types/conversation.js").Conversation} Conversation
 * @typedef {import("../types/conversation.js").Message} Message
 * @typedef {import("../types/conversation.js").MessageRole} MessageRole
 * @typedef {string | import("mongoose").Types.ObjectId} Id
 */

/** Longest preview kept in `conversation.lastMessage`. */
const PREVIEW_LENGTH = 200;

/**
 * Create a conversation for a user.
 * @param {Id} userId Owner of the conversation.
 * @param {string} [title] Optional title; the schema default is used when omitted.
 * @returns {Promise<import("mongoose").HydratedDocument<Conversation>>} The created conversation.
 */
export async function createConversation(userId, title) {
  return ConversationModel.create(title ? { user: userId, title } : { user: userId });
}

/**
 * Find a conversation by id, only if it belongs to the given user.
 * @param {Id} conversationId Conversation id.
 * @param {Id} userId Expected owner.
 * @returns {Promise<import("mongoose").HydratedDocument<Conversation> | null>} The conversation, or `null`.
 */
export async function findConversationByIdForUser(conversationId, userId) {
  return ConversationModel.findOne({ _id: conversationId, user: userId }).exec();
}

/**
 * List a user's conversations, most recently active first.
 * @param {Id} userId Owner.
 * @param {{ limit?: number, skip?: number }} [options] Pagination.
 * @returns {Promise<Conversation[]>} Plain conversation objects.
 */
export async function listConversationsByUser(userId, { limit = 20, skip = 0 } = {}) {
  return ConversationModel.find({ user: userId })
    .sort({ lastUpdated: -1 })
    .skip(skip)
    .limit(limit)
    .lean()
    .exec();
}

/**
 * Rename a conversation owned by the user.
 * @param {Id} conversationId Conversation id.
 * @param {Id} userId Expected owner.
 * @param {string} title New title.
 * @returns {Promise<import("mongoose").HydratedDocument<Conversation> | null>} The updated conversation, or `null`.
 */
export async function updateConversationTitle(conversationId, userId, title) {
  return ConversationModel.findOneAndUpdate(
    { _id: conversationId, user: userId },
    { title },
    { returnDocument: "after", runValidators: true },
  ).exec();
}

/**
 * Delete a conversation owned by the user, along with all its messages.
 * @param {Id} conversationId Conversation id.
 * @param {Id} userId Expected owner.
 * @returns {Promise<boolean>} `true` if a conversation was deleted.
 */
export async function deleteConversation(conversationId, userId) {
  const deleted = await ConversationModel.findOneAndDelete({ _id: conversationId, user: userId }).exec();
  if (!deleted) return false;
  await MessageModel.deleteMany({ conversation: deleted._id }).exec();
  return true;
}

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
