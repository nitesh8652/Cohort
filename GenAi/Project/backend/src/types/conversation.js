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
 * @property {Date} createdAt
 */

export {};
