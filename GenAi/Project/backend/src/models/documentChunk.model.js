import mongoose from "mongoose";

/**
 * Chunk of a document's text with its vector. `user`, `fileName` and
 * `pageNumber` are copied here so a search can filter and cite without a join.
 */
export const documentChunkSchema = new mongoose.Schema(
  {
    document: { type: mongoose.Schema.Types.ObjectId, ref: "Document", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    fileName: { type: String, required: true },
    pageNumber: { type: Number, required: true, min: 1 },
    chunkIndex: { type: Number, required: true, min: 0 },
    text: { type: String, required: true },
    embedding: { type: [Number], required: true, select: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

documentChunkSchema.index({ document: 1, chunkIndex: 1 });

/** Atlas Vector Search index, created by `npm run setup:recall`. */
export const DOCUMENT_CHUNK_VECTOR_INDEX = {
  name: "document_chunk_embeddings",
  type: "vectorSearch",
  definition: {
    fields: [
      { type: "vector", path: "embedding", numDimensions: 1536, similarity: "cosine" },
      { type: "filter", path: "user" },
      { type: "filter", path: "document" },
    ],
  },
};

/** @type {import("mongoose").Model<import("../types/document.js").DocumentChunk>} */
export const DocumentChunkModel = mongoose.model("DocumentChunk", documentChunkSchema);
