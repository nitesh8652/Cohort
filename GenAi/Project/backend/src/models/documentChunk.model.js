import mongoose from "mongoose";
import { DOCUMENT_UNITS } from "./document.model.js";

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
    unit: { type: String, enum: DOCUMENT_UNITS, default: "page" },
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

/**
 * Atlas Search index for words, created by `npm run setup:recall`. The text is
 * indexed twice: as words, and with codes like "INV-2024/17" in one piece,
 * which would otherwise match every other "INV" and "2024".
 */
export const DOCUMENT_CHUNK_TEXT_INDEX = {
  name: "document_chunk_text",
  type: "search",
  definition: {
    analyzers: [
      // Folding ignores case and accents, so "jose" finds "José".
      { name: "words", tokenizer: { type: "standard" }, tokenFilters: [{ type: "icuFolding" }] },
      {
        name: "codes",
        tokenizer: { type: "regexSplit", pattern: "[^\\p{L}\\p{N}._/#-]+" },
        tokenFilters: [
          { type: "icuFolding" },
          { type: "regex", pattern: "^[._/#-]+|[._/#-]+$", replacement: "", matches: "all" }, // the full stop after a code
          { type: "length", min: 1 },
        ],
      },
    ],
    mappings: {
      dynamic: false,
      fields: {
        user: { type: "objectId" },
        document: { type: "objectId" },
        text: { type: "string", analyzer: "words", multi: { codes: { type: "string", analyzer: "codes" } } },
      },
    },
  },
};

/** @type {import("mongoose").Model<import("../types/document.js").DocumentChunk>} */
export const DocumentChunkModel = mongoose.model("DocumentChunk", documentChunkSchema);
