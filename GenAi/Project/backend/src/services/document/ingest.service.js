import { setImmediate as nextTick } from "node:timers/promises";
import { CohereEmbeddings } from "@langchain/cohere";
import { env } from "../../config/env.js";
import {
  deleteChunks,
  failProcessingDocuments,
  markDocumentFailed,
  markDocumentReady,
  saveChunks,
} from "../../DAO/document.dao.js";
import { AppError } from "../../utils/AppError.js";
import { chunkPage } from "./chunk.service.js";
import { readPages } from "./pdf.service.js";

/** Compressed text can be far larger than the file. This is around 1,000 full pages. */
const MAX_CHARACTERS = 3_000_000;

const embeddings = new CohereEmbeddings({
  model: "embed-v4.0", // 1536 dimensions, as set in the vector index
  apiKey: env.COHERE_KEY,
  // Nobody is waiting on a request here, so go gently and retry through rate limits.
  maxConcurrency: 2,
  maxRetries: 5,
});

/** Extract and chunk a PDF page by page, so every chunk belongs to exactly one page. */
async function extractChunks(content) {
  const chunks = [];
  let pageCount = 0;
  let characters = 0;
  for await (const { pageNumber, blocks } of readPages(content)) {
    pageCount = pageNumber;
    characters += blocks.reduce((sum, { text }) => sum + text.length, 0);
    if (characters > MAX_CHARACTERS) throw new AppError(422, "This document has too much text. Please split it up.");
    for (const text of chunkPage(blocks)) chunks.push({ pageNumber, text });
    await nextTick(); // let other requests run between pages
  }
  if (chunks.length === 0) {
    throw new AppError(422, "No text was found in this document. Scanned pages are not supported.");
  }
  return { pageCount, chunks };
}

/** Reason to show the user; internal details stay in the log. */
function failureReason(error) {
  if (error instanceof AppError) return error.message;
  if (error?.name === "PasswordException") return "This PDF is password protected.";
  if (error?.name === "InvalidPDFException") return "This PDF is damaged and could not be read.";
  return "The document could not be processed. Please try uploading it again.";
}

/**
 * Extract, chunk, embed and store a document, then mark it "ready" or
 * "failed". Never throws, as it runs after the response has been sent.
 * @param {import("../../types/document.js").UserDocumentFile} document
 * @param {Buffer} content The PDF.
 * @returns {Promise<void>}
 */
export async function processDocument({ _id, user, fileName }, content) {
  try {
    const { pageCount, chunks } = await extractChunks(content);
    const vectors = await embeddings.embedDocuments(chunks.map(({ text }) => text));
    await saveChunks(
      chunks.map(({ pageNumber, text }, chunkIndex) => ({
        document: _id,
        user,
        fileName,
        pageNumber,
        chunkIndex,
        text,
        embedding: vectors[chunkIndex],
      })),
    );
    await markDocumentReady(_id, { pageCount, chunkCount: chunks.length });
  } catch (error) {
    console.error(`[document] ${_id} failed:`, error?.message ?? error);
    try {
      await markDocumentFailed(_id, failureReason(error));
      await deleteChunks([_id]); // some may have been stored
    } catch (cleanupError) {
      console.error(`[document] ${_id} cleanup failed:`, cleanupError?.message ?? cleanupError);
    }
  }
}

/**
 * Fail documents left "processing" when the server stopped. Call once at
 * startup, before accepting uploads. Assumes a single server process.
 * @returns {Promise<void>}
 */
export async function failInterruptedDocuments() {
  const ids = await failProcessingDocuments("Processing was interrupted. Please upload the document again.");
  if (ids.length > 0) await deleteChunks(ids);
}
