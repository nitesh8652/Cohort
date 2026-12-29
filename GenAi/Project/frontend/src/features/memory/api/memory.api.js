import { httpClient } from "../../../shared/api/httpClient.js";

/**
 * @typedef {Object} FactVersion
 * @property {string} text
 * @property {string} savedAt
 * @property {"assistant" | "user"} savedBy
 * @property {{ id: string, title: string } | null} chat Where it was learned, unless that chat was deleted.
 *
 * @typedef {FactVersion & { id: string, history: FactVersion[], removedAt: string | null }} Fact
 * `history` holds the versions the assistant replaced, oldest first.
 */

/** @returns {Promise<{ facts: Fact[], removed: Fact[] }>} Facts, and those the assistant removed lately. */
export async function fetchMemory() {
  const { data } = await httpClient.get("/memory");
  return data.data;
}

/** @param {string} text @returns {Promise<void>} */
export async function addFact(text) {
  await httpClient.post("/memory", { text });
}

/** @param {string} factId @param {string} text @returns {Promise<void>} */
export async function editFact(factId, text) {
  await httpClient.patch(`/memory/${factId}`, { text });
}

/** Delete a fact for good. @param {string} factId @returns {Promise<void>} */
export async function deleteFact(factId) {
  await httpClient.delete(`/memory/${factId}`);
}

/** Bring back a fact the assistant removed. @param {string} factId @returns {Promise<void>} */
export async function restoreFact(factId) {
  await httpClient.post(`/memory/${factId}/restore`);
}
