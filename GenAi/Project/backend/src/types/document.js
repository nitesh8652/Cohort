/**
 * Uploaded document domain types (JSDoc). Import them with
 * `import("../types/document.js").X`.
 */

/**
 * @typedef {"processing" | "ready" | "failed"} DocumentStatus
 */

/**
 * Persisted document record, mirroring `documentSchema` in models/document.model.js.
 * @typedef {Object} UserDocumentFile
 * @property {import("mongoose").Types.ObjectId} _id Also names the saved file.
 * @property {import("mongoose").Types.ObjectId} user Owner.
 * @property {string} fileName Name the user gave the file. Never used as a path.
 * @property {string} mimeType
 * @property {number} size In bytes.
 * @property {DocumentStatus} status
 * @property {string | null} error Why processing failed, safe to show to the user.
 * @property {number} pageCount
 * @property {number} chunkCount
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * Persisted chunk, mirroring `documentChunkSchema` in models/documentChunk.model.js.
 * @typedef {Object} DocumentChunk
 * @property {import("mongoose").Types.ObjectId} _id
 * @property {import("mongoose").Types.ObjectId} document
 * @property {import("mongoose").Types.ObjectId} user
 * @property {string} fileName
 * @property {number} pageNumber The one page the text is from, counted from 1.
 * @property {number} chunkIndex Position in the document, counted from 0.
 * @property {string} text
 * @property {number[]} [embedding] Not loaded by default.
 */

/**
 * A paragraph or heading of a page.
 * @typedef {Object} Block
 * @property {string} text
 * @property {boolean} heading
 */

export {};
