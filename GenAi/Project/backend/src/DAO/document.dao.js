import { DocumentModel } from "../models/document.model.js";
import { DocumentChunkModel } from "../models/documentChunk.model.js";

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
 * @param {Id} documentId
 * @param {{ pageCount: number, chunkCount: number }} counts
 * @returns {Promise<void>}
 */
export async function markDocumentReady(documentId, { pageCount, chunkCount }) {
  await DocumentModel.updateOne({ _id: documentId }, { status: "ready", error: null, pageCount, chunkCount }).exec();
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
