import { ConversationModel } from "../models/conversation.model.js";
import { MessageModel } from "../models/message.model.js";
import { sendSuccess } from "../utils/apiResponse.js";

/**
 * @typedef {import("../types/conversation.js").Conversation} Conversation
 * @typedef {string | import("mongoose").Types.ObjectId} Id
 */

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
    .select("-summary -summaries -summarizedCount")
    .sort({ lastUpdated: -1 })
    .skip(skip)
    .limit(limit)
    .lean()
    .exec();
}

/**
 * Get a user's latest conversations with their summaries, most recent first.
 * @param {Id} userId Owner.
 * @param {{ excludeConversationId: Id, since?: Date, limit: number }} options
 * @returns {Promise<import("mongoose").HydratedDocument<Conversation>[]>}
 */
export async function listRecentChats(userId, { excludeConversationId, since, limit }) {
  return ConversationModel.find({
    user: userId,
    _id: { $ne: excludeConversationId },
    ...(since && { lastUpdated: { $gte: since } }),
  })
    .sort({ lastUpdated: -1 })
    .limit(limit)
    .exec();
}

/**
 * Rename a conversation owned by the user. Doesn't count as activity, so
 * `lastUpdated` (and the sidebar order) stays the same.
 * @param {Id} conversationId Conversation id.
 * @param {Id} userId Expected owner.
 * @param {string} title New title.
 * @returns {Promise<import("mongoose").HydratedDocument<Conversation> | null>} The updated conversation, or `null`.
 */
export async function updateConversationTitle(conversationId, userId, title) {
  return ConversationModel.findOneAndUpdate(
    { _id: conversationId, user: userId },
    { title },
    { returnDocument: "after", runValidators: true, timestamps: false },
  ).exec();
}

/**
 * Add documents to a conversation, skipping those it already has.
 * @param {Id} conversationId Conversation id.
 * @param {Id[]} documentIds
 * @returns {Promise<void>}
 */
export async function attachDocuments(conversationId, documentIds) {
  await ConversationModel.updateOne(
    { _id: conversationId },
    { $addToSet: { documents: { $each: documentIds } }, $set: { hadFiles: true } },
  ).exec();
}

/**
 * Remove a document from the conversation it is in, if any.
 * @param {Id} documentId
 * @returns {Promise<void>}
 */
export async function detachDocument(documentId) {
  await ConversationModel.updateMany(
    { documents: documentId },
    { $pull: { documents: documentId } },
    { timestamps: false },
  ).exec();
}

/**
 * Whether any of the documents is in a conversation other than the given one.
 * @param {Id[]} documentIds
 * @param {Id} [conversationId]
 * @returns {Promise<boolean>}
 */
export async function isInOtherConversation(documentIds, conversationId) {
  const found = await ConversationModel.exists({
    documents: { $in: documentIds },
    ...(conversationId && { _id: { $ne: conversationId } }),
  }).exec();
  return found !== null;
}

/**
 * Record that web or document content entered a conversation. Never unset.
 * @param {Id} conversationId Conversation id.
 * @returns {Promise<void>}
 * @throws {Error} When the conversation doesn't exist.
 */
export async function markWebSearchUsed(conversationId) {
  const { matchedCount } = await ConversationModel.updateOne({ _id: conversationId }, { usedWebSearch: true }).exec();
  if (matchedCount !== 1) throw new Error("conversation not found");
}

/**
 * Whether web or document content ever entered a conversation.
 * @param {Id} conversationId Conversation id.
 * @returns {Promise<boolean>}
 * @throws {Error} When the conversation doesn't exist.
 */
export async function hasUsedWebSearch(conversationId) {
  const conversation = await ConversationModel.findById(conversationId).select("usedWebSearch").lean().exec();
  if (!conversation) throw new Error("conversation not found");
  return Boolean(conversation.usedWebSearch);
}

/**
 * Replace a conversation's summaries, unless another request already moved them past
 * `from`. Doesn't count as activity, so `lastUpdated` stays the same.
 * @param {Id} conversationId Conversation id.
 * @param {{ summaries: string[], from: number, to: number }} update Messages covered before and after.
 * @returns {Promise<void>}
 */
export async function saveConversationSummaries(conversationId, { summaries, from, to }) {
  await ConversationModel.updateOne(
    // Conversations created before summaries existed have no count stored.
    { _id: conversationId, summarizedCount: from === 0 ? { $in: [0, null] } : from },
    // `summaries` now includes the old single summary, if there was one.
    { summaries, summary: "", summarizedCount: to },
    { timestamps: false },
  ).exec();
}

/**
 * Delete a conversation owned by the user, along with all its messages. Its documents are kept.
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
 * Titles of those of the given conversations that still exist and belong to the user.
 * @param {string[]} conversationIds
 * @param {string} userId Expected owner.
 * @returns {Promise<Map<string, string>>} Titles by id.
 */
export async function findConversationTitles(conversationIds, userId) {
  if (conversationIds.length === 0) return new Map();
  const found = await ConversationModel.find({ _id: { $in: conversationIds }, user: userId }).select("title").lean().exec();
  return new Map(found.map(({ _id, title }) => [String(_id), title]));
}
