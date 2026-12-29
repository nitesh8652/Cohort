/**
 * Memory types (JSDoc). Import them with `import("../types/fact.js").X`.
 */

/**
 * A text with where it came from.
 * @typedef {Object} FactVersion
 * @property {string} text
 * @property {Date} savedAt
 * @property {"assistant" | "user"} savedBy
 * @property {import("mongoose").Types.ObjectId | null} conversation The chat it was learned in, if any.
 */

/**
 * Persisted fact, mirroring `factSchema` in models/fact.model.js.
 * @typedef {FactVersion & {
 *   _id: import("mongoose").Types.ObjectId,
 *   user: import("mongoose").Types.ObjectId,
 *   history: FactVersion[],
 *   removedAt: Date | null,
 * }} Fact
 */

export {};
