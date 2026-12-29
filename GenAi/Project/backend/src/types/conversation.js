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
 * @property {import("mongoose").Types.ObjectId[]} documents Files attached to this chat.
 * @property {boolean} hadFiles Files were attached at some time, so web searches need the user's permission.
 * @property {boolean} usedWebSearch Web or document content entered the chat, so it can't save memory.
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
 * Part of a document cited in a reply.
 * @typedef {Object} Source
 * @property {number} number How the reply refers to it, like [2].
 * @property {import("mongoose").Types.ObjectId} document
 * @property {string} fileName
 * @property {import("./document.js").DocumentUnit} unit
 * @property {number} pageNumber
 * @property {string} excerpt Start of the text.
 */

/**
 * Persisted message, mirroring `messageSchema` in models/message.model.js.
 * @typedef {Object} Message
 * @property {import("mongoose").Types.ObjectId} _id
 * @property {MessageRole} role
 * @property {string} content
 * @property {{ document: import("mongoose").Types.ObjectId, fileName: string }[]} [files] Files sent with it, only on user messages that have some.
 * @property {Source[]} [sources] Documents cited, only on replies that do.
 * @property {import("mongoose").Types.ObjectId} conversation
 * @property {import("mongoose").Types.ObjectId} [user] Owner, set with `embedding`. Not loaded by default.
 * @property {number[]} [embedding] Vector for recall from other chats. Not loaded by default.
 * @property {Date} createdAt
 */

export {};
