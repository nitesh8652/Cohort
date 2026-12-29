import mongoose from "mongoose";

export const DOCUMENT_STATUSES = ["processing", "ready", "failed"];

export const DOCUMENT_UNITS = ["page", "slide", "section"];

/**
 * Uploaded document. The file itself is on disk, named after `_id`; its text
 * is in the DocumentChunk collection.
 */
export const documentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    status: { type: String, enum: DOCUMENT_STATUSES, default: "processing", index: true },
    error: { type: String, default: null },
    // What `pageCount` counts; not every format has pages.
    unit: { type: String, enum: DOCUMENT_UNITS, default: "page" },
    pageCount: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

/** @type {import("mongoose").Model<import("../types/document.js").UserDocumentFile>} */
export const DocumentModel = mongoose.model("Document", documentSchema);
