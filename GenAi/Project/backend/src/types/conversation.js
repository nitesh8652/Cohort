/**
 * Conversation and message domain types (JSDoc). Import them with
 * `import("../types/conversation.js").X`.
 */

/**
 * Persisted conversation, mirroring `conversationSchema` in
 * models/conversation.model.js.
 * @typedef {Object} Conversation
 * @property {import("mongoose").Types.ObjectId} _id
 * @property {import("mongoose").Types.ObjectId} user
 * @property {string} title
 * @property {string} lastMessage
 * @property {boolean} usedWebSearch Web content entered the chat, so it can't save memory.
 * @property {string[]} summaries Summaries of the oldest messages, oldest first.
 * @property {string} summary Single summary used before `summaries`. Read both with `getSummaries`.
 * @property {number} summarizedCount How many of the oldest messages the summaries cover.
 * @property {Date} createdAt
 * @property {Date} lastUpdated
 */

/**
 * @typedef {"user" | "assistant" | "tool"} MessageRole
 */

/**
 * Persisted message, mirroring `messageSchema` in models/message.model.js.
 * @typedef {Object} Message
 * @property {import("mongoose").Types.ObjectId} _id
 * @property {MessageRole} role
 * @property {string} content
 * @property {import("mongoose").Types.ObjectId} conversation
 * @property {import("mongoose").Types.ObjectId} [user] Owner, set with `embedding`. Not loaded by default.
 * @property {number[]} [embedding] Vector for recall from other chats. Not loaded by default.
 * @property {Date} createdAt
 */

export {};
