import mongoose from "mongoose";
import { DocumentModel } from "../models/document.model.js";
import { DOCUMENT_CHUNK_TEXT_INDEX, DOCUMENT_CHUNK_VECTOR_INDEX, DocumentChunkModel } from "../models/documentChunk.model.js";

/**
 * @typedef {import("../types/document.js").UserDocumentFile} UserDocumentFile
 * @typedef {import("../types/document.js").DocumentChunk} DocumentChunk
 * @typedef {string | import("mongoose").Types.ObjectId} Id
 */

/**
 * Create a document record with the status "processing".
 * @param {{ _id: Id, user: Id, fileName: string, mimeType: string, size: number }} input
 * @returns {Promise<import("mongoose").HydratedDocument<UserDocumentFile>>}
 */
export async function createDocument(input) {
  return DocumentModel.create({ ...input, status: "processing" });
}

/**
 * Find a document by id, only if it belongs to the given user.
 * @param {Id} documentId
 * @param {Id} userId Expected owner.
 * @returns {Promise<import("mongoose").HydratedDocument<UserDocumentFile> | null>}
 */
export async function findDocumentByIdForUser(documentId, userId) {
  return DocumentModel.findOne({ _id: documentId, user: userId }).exec();
}

/**
 * Find those of the given documents that exist and belong to the user, in no particular order.
 * @param {Id[]} documentIds
 * @param {Id} userId Expected owner.
 * @returns {Promise<UserDocumentFile[]>} Plain objects.
 */
export async function findDocumentsForUser(documentIds, userId) {
  return DocumentModel.find({ _id: { $in: documentIds }, user: userId }).lean().exec();
}

/**
 * Delete only the records. To delete a document completely, use
 * `deleteDocuments` in services/document/attachment.service.js.
 * @param {Id[]} documentIds
 * @returns {Promise<void>}
 */
export async function deleteDocumentRecords(documentIds) {
  await DocumentModel.deleteMany({ _id: { $in: documentIds } }).exec();
}

/**
 * @param {Id} documentId
 * @param {{ unit: import("../types/document.js").DocumentUnit, pageCount: number, chunkCount: number }} details
 * @returns {Promise<boolean>} `false` if the document was deleted in the meantime.
 */
export async function markDocumentReady(documentId, { unit, pageCount, chunkCount }) {
  const { matchedCount } = await DocumentModel.updateOne(
    { _id: documentId },
    { status: "ready", error: null, unit, pageCount, chunkCount },
  ).exec();
  return matchedCount === 1;
}

/**
 * @param {Id} documentId
 * @param {string} error Reason, shown to the user.
 * @returns {Promise<void>}
 */
export async function markDocumentFailed(documentId, error) {
  await DocumentModel.updateOne({ _id: documentId }, { status: "failed", error }).exec();
}

/**
 * Fail every document still marked as processing.
 * @param {string} error Reason, shown to the user.
 * @returns {Promise<Id[]>} Ids of the documents.
 */
export async function failProcessingDocuments(error) {
  const ids = await DocumentModel.find({ status: "processing" }).distinct("_id").exec();
  if (ids.length > 0) {
    await DocumentModel.updateMany({ _id: { $in: ids }, status: "processing" }, { status: "failed", error }).exec();
  }
  return ids;
}

/**
 * Store a document's chunks.
 * @param {Omit<DocumentChunk, "_id">[]} chunks
 * @returns {Promise<void>}
 */
export async function saveChunks(chunks) {
  await DocumentChunkModel.insertMany(chunks);
}

/**
 * Delete all chunks of the given documents.
 * @param {Id[]} documentIds
 * @returns {Promise<void>}
 */
export async function deleteChunks(documentIds) {
  await DocumentChunkModel.deleteMany({ document: { $in: documentIds } }).exec();
}

// Aggregations don't cast, so ids must already be ObjectIds.
const toObjectId = (value) => new mongoose.Types.ObjectId(String(value));

/**
 * Find the chunks closest to a vector, best match first. Needs MongoDB Atlas
 * with the index from `npm run setup:recall`.
 * @param {number[]} vector Embedded search text.
 * @param {{ userId: Id, documentIds: Id[], limit: number, timeoutMs: number }} options Only these documents of this user are searched.
 * @returns {Promise<DocumentChunk[]>}
 */
export async function searchChunksByMeaning(vector, { userId, documentIds, limit, timeoutMs }) {
  return DocumentChunkModel.aggregate([
    {
      $vectorSearch: {
        index: DOCUMENT_CHUNK_VECTOR_INDEX.name,
        path: "embedding",
        queryVector: vector,
        exact: true, // a chat has few chunks, so compare them all instead of approximating
        limit,
        filter: { user: toObjectId(userId), document: { $in: documentIds.map(toObjectId) } },
      },
    },
    { $project: { embedding: 0 } },
  ])
    .option({ maxTimeMS: timeoutMs })
    .exec();
}

/**
 * Find the chunks that share the most telling words with a text, best match
 * first. Whole codes count more than their parts. Needs MongoDB Atlas with the
 * index from `npm run setup:recall`; without the index, Atlas finds nothing.
 * @param {string} text
 * @param {{ userId: Id, documentIds: Id[], limit: number, timeoutMs: number }} options Only these documents of this user are searched.
 * @returns {Promise<DocumentChunk[]>}
 */
export async function searchChunksByWords(text, { userId, documentIds, limit, timeoutMs }) {
  return DocumentChunkModel.aggregate([
    {
      $search: {
        index: DOCUMENT_CHUNK_TEXT_INDEX.name,
        compound: {
          filter: [
            { equals: { path: "user", value: toObjectId(userId) } },
            { in: { path: "document", value: documentIds.map(toObjectId) } },
          ],
          should: [
            { text: { query: text, path: "text" } },
            { text: { query: text, path: { value: "text", multi: "codes" }, score: { boost: { value: 3 } } } },
          ],
          minimumShouldMatch: 1,
        },
      },
    },
    { $limit: limit },
    { $project: { embedding: 0 } },
  ])
    .option({ maxTimeMS: timeoutMs })
    .exec();
}

/**
 * Get the chunks of a range of pages, in order.
 * @param {Id} documentId
 * @param {Id} userId Expected owner.
 * @param {{ from: number, to: number, limit: number }} options Pages from `from` to `to`, both included.
 * @returns {Promise<DocumentChunk[]>} Plain objects.
 */
export async function getChunksInPages(documentId, userId, { from, to, limit }) {
  return DocumentChunkModel.find({ document: documentId, user: userId, pageNumber: { $gte: from, $lte: to } })
    .sort({ chunkIndex: 1 })
    .limit(limit)
    .lean()
    .exec();
}
