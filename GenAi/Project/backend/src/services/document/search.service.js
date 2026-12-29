import { CohereEmbeddings, CohereRerank } from "@langchain/cohere";
import { env } from "../../config/env.js";
import { searchChunksByMeaning, searchChunksByWords } from "../../DAO/document.dao.js";

/**
 * Hybrid search in the files of a chat. Vectors find text that means the same
 * but often miss codes and names, which the word search finds. A reranker then
 * reads the best of both next to the question and puts them in order.
 *
 * @typedef {import("../../types/document.js").DocumentChunk} DocumentChunk
 */

/** Chunks taken from each search. The reranker sees at most twice as many. */
const CANDIDATES = 25;

/** Softens the lead of the first places when rankings are merged; 60 is the usual value. */
const RANK_OFFSET = 60;

const SEARCH_TIMEOUT_MS = 10_000;

/** Reranking only improves the order: past this, the merged order is used. */
const RERANK_TIMEOUT_SECONDS = 4;

const embeddings = new CohereEmbeddings({
  model: "embed-v4.0", // 1536 dimensions, as set in the vector index
  apiKey: env.COHERE_KEY,
  maxRetries: 2,
});

export const reranker = new CohereRerank({ model: "rerank-v5.0-fast", apiKey: env.COHERE_KEY });

/**
 * Merge rankings by place, as the scores of the two searches can't be compared
 * (reciprocal rank fusion). A chunk found by both moves up.
 * @param {DocumentChunk[][]} rankings Each with the best match first.
 * @returns {DocumentChunk[]}
 */
export function mergeRankings(rankings) {
  const merged = new Map();
  for (const ranking of rankings) {
    ranking.forEach((chunk, place) => {
      const entry = merged.get(String(chunk._id)) ?? { chunk, score: 0 };
      entry.score += 1 / (RANK_OFFSET + place + 1);
      merged.set(String(chunk._id), entry);
    });
  }
  return [...merged.values()].sort((a, b) => b.score - a.score).map(({ chunk }) => chunk);
}

/** The chunks that answer the query best. Falls back to the given order if the reranker fails. */
async function rerank(query, chunks, limit, signal) {
  if (chunks.length <= limit) return chunks; // the model gets all of them anyway
  try {
    const { results } = await reranker.client.rerank(
      { model: reranker.model, query, documents: chunks.map(({ text }) => text), topN: limit },
      { timeoutInSeconds: RERANK_TIMEOUT_SECONDS, maxRetries: 0, abortSignal: signal },
    );
    return results.map(({ index }) => chunks[index]);
  } catch (error) {
    if (!signal?.aborted) console.error("[document] reranking failed, using the merged order:", error?.message ?? error);
    return chunks.slice(0, limit);
  }
}

/**
 * Find the chunks that fit a query best. If one of the two searches fails, the other is used alone.
 * @param {string} query
 * @param {{ userId: string, documentIds: import("mongoose").Types.ObjectId[], limit: number, signal?: AbortSignal }} options
 *        Only these documents of this user are searched.
 * @returns {Promise<DocumentChunk[]>} Best match first.
 * @throws When both searches fail.
 */
export async function findChunks(query, { userId, documentIds, limit, signal }) {
  const options = { userId, documentIds, limit: CANDIDATES, timeoutMs: SEARCH_TIMEOUT_MS };
  const searches = await Promise.allSettled([
    embeddings.embedQuery(query).then((vector) => searchChunksByMeaning(vector, options)),
    searchChunksByWords(query, options),
  ]);
  const failed = searches.filter(({ status }) => status === "rejected");
  if (failed.length === searches.length) throw failed[0].reason;
  for (const { reason } of failed) console.error("[document] one of the searches failed:", reason?.message ?? reason);

  const rankings = searches.filter(({ status }) => status === "fulfilled").map(({ value }) => value);
  return rerank(query, mergeRankings(rankings), limit, signal);
}
