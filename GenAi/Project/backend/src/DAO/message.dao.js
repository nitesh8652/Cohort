import mongoose from "mongoose";
import { ConversationModel } from "../models/conversation.model.js";
import { MESSAGE_VECTOR_INDEX, MessageModel } from "../models/message.model.js";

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
 * @param {Pick<Message, "files" | "sources">} [extras] Files sent with it, or documents the text cites.
 * @returns {Promise<import("mongoose").HydratedDocument<Message>>} The created message.
 */
export async function addMessage(conversationId, role, content, { files = [], sources = [] } = {}) {
  const message = await MessageModel.create({
    conversation: conversationId,
    role,
    content,
    ...(files.length > 0 && { files }),
    ...(sources.length > 0 && { sources }),
  });
  await ConversationModel.updateOne(
    { _id: conversationId },
    { lastMessage: content.slice(0, PREVIEW_LENGTH) },
  ).exec();
  return message;
}

/**
 * Get a conversation's messages in chronological order.
 * @param {Id} conversationId Conversation id.
 * @param {{ limit?: number, role?: MessageRole }} [options] Return at most the latest `limit` messages, optionally of one role.
 * @returns {Promise<Message[]>} Plain message objects, oldest first.
 */
export async function getMessagesByConversation(conversationId, { limit, role } = {}) {
  const filter = { conversation: conversationId, ...(role && { role }) };
  if (!limit) {
    return MessageModel.find(filter).sort({ createdAt: 1 }).lean().exec();
  }
  const latest = await MessageModel.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean()
    .exec();
  return latest.reverse();
}

/**
 * Get a conversation's messages in chronological order, without the oldest ones.
 * @param {Id} conversationId Conversation id.
 * @param {number} skip How many of the oldest messages to leave out.
 * @returns {Promise<Message[]>} Plain message objects, oldest first.
 */
export async function getMessagesAfter(conversationId, skip) {
  return MessageModel.find({ conversation: conversationId }).sort({ createdAt: 1 }).skip(skip).lean().exec();
}

/**
 * Store the vectors of a user's messages.
 * @param {Id} userId Owner of the messages.
 * @param {{ messageId: Id, embedding: number[] }[]} items
 * @returns {Promise<void>}
 */
export async function saveEmbeddings(userId, items) {
  await MessageModel.bulkWrite(
    items.map(({ messageId, embedding }) => ({
      updateOne: { filter: { _id: messageId }, update: { user: userId, embedding } },
    })),
  );
}

/**
 * Get a conversation's messages that have no vector yet.
 * @param {Id} conversationId Conversation id.
 * @returns {Promise<Message[]>} Plain message objects.
 */
export async function getUnembeddedMessages(conversationId) {
  return MessageModel.find({ conversation: conversationId, embedding: { $exists: false } }).lean().exec();
}

/**
 * Find a user's messages closest to a vector, best match first. Needs MongoDB
 * Atlas with the index from `npm run setup:recall`.
 * @param {number[]} vector Embedded search text.
 * @param {{ userId: Id, excludeConversationId: Id, since?: Date, limit: number, timeoutMs: number }} options
 * @returns {Promise<{ role: MessageRole, content: string, createdAt: Date, title: string, score: number }[]>}
 */
export async function searchMessages(vector, { userId, excludeConversationId, since, limit, timeoutMs }) {
  // Aggregations don't cast, so ids must already be ObjectIds.
  const id = (value) => new mongoose.Types.ObjectId(String(value));
  return MessageModel.aggregate([
    {
      $vectorSearch: {
        index: MESSAGE_VECTOR_INDEX.name,
        path: "embedding",
        queryVector: vector,
        numCandidates: limit * 20,
        limit,
        filter: {
          user: id(userId),
          conversation: { $ne: id(excludeConversationId) },
          ...(since && { createdAt: { $gte: since } }),
        },
      },
    },
    {
      $lookup: {
        from: ConversationModel.collection.name,
        localField: "conversation",
        foreignField: "_id",
        as: "chat",
      },
    },
    {
      $project: {
        _id: 0,
        role: 1,
        content: 1,
        createdAt: 1,
        title: { $first: "$chat.title" },
        score: { $meta: "vectorSearchScore" },
      },
    },
  ])
    .option({ maxTimeMS: timeoutMs })
    .exec();
}
