import { httpClient } from "../../../shared/api/httpClient.js";

/**
 * @typedef {Object} ChatDocument
 * @property {string} id
 * @property {string} fileName
 * @property {"processing" | "ready" | "failed"} status
 * @property {string | null} error Why it failed.
 */

/**
 * Upload a file. The server then processes it in the background: follow it with `fetchDocument`.
 * @param {File} file
 * @param {AbortSignal} [signal]
 * @returns {Promise<ChatDocument>}
 */
export async function uploadDocument(file, signal) {
  const form = new FormData();
  form.append("file", file);
  // Replaces the client's JSON default; the browser adds the boundary.
  const { data } = await httpClient.post("/documents", form, { signal, headers: { "Content-Type": "multipart/form-data" } });
  return data.data.document;
}

/** @param {string} documentId @param {AbortSignal} [signal] @returns {Promise<ChatDocument>} */
export async function fetchDocument(documentId, signal) {
  const { data } = await httpClient.get(`/documents/${documentId}`, { signal });
  return data.data.document;
}

/** Delete a document, also from its chat. @param {string} documentId @returns {Promise<void>} */
export async function deleteDocument(documentId) {
  await httpClient.delete(`/documents/${documentId}`);
}

/** @param {string} conversationId @returns {Promise<ChatDocument[]>} The files of a chat. */
export async function fetchConversationDocuments(conversationId) {
  const { data } = await httpClient.get(`/conversation/${conversationId}/documents`);
  return data.data.documents;
}

/** @param {string} documentId @returns {Promise<Blob>} The original file. */
export async function fetchDocumentFile(documentId) {
  const { data } = await httpClient.get(`/documents/${documentId}/file`, { responseType: "blob" });
  return data;
}
