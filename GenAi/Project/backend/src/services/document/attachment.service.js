import { isInOtherConversation } from "../../DAO/conversation.dao.js";
import { deleteChunks, deleteDocumentRecords, findDocumentsForUser } from "../../DAO/document.dao.js";
import { AppError } from "../../utils/AppError.js";
import { deleteFile } from "./storage.service.js";

/** Most documents in one chat. The composer enforces the same limit. */
export const MAX_DOCUMENTS = 5;

/**
 * Get the documents a message can use: those already in its chat, plus newly
 * attached ones, which must be the user's own, ready, and not in another chat.
 * @param {string} userId
 * @param {import("../../types/conversation.js").Conversation | null} conversation `null` for a new chat.
 * @param {string[]} attachedIds
 * @returns {Promise<import("../../types/document.js").UserDocumentFile[]>}
 * @throws {AppError}
 */
export async function getChatDocuments(userId, conversation, attachedIds) {
  const current = (conversation?.documents ?? []).map(String);
  const added = [...new Set(attachedIds.map((id) => id.toLowerCase()))].filter((id) => !current.includes(id));
  const ids = [...current, ...added];
  if (ids.length === 0) return [];

  const reject = (message) => {
    throw new AppError(422, message, [{ field: "documents", message }]);
  };
  if (added.length > 0 && ids.length > MAX_DOCUMENTS) reject(`A chat can have at most ${MAX_DOCUMENTS} files`);

  const found = new Map((await findDocumentsForUser(ids, userId)).map((document) => [String(document._id), document]));
  for (const id of added) {
    if (!found.has(id)) reject("An attached file no longer exists. Remove it and try again.");
    if (found.get(id).status !== "ready") reject(`${found.get(id).fileName} is not ready yet`);
  }
  if (added.length > 0 && (await isInOtherConversation(added, conversation?._id))) {
    reject("An attached file already belongs to another chat");
  }
  return ids.map((id) => found.get(id)).filter(Boolean);
}

/**
 * Delete documents with their chunks and files.
 * @param {import("../../types/document.js").UserDocumentFile[]} documents
 * @returns {Promise<void>}
 */
export async function deleteDocuments(documents) {
  if (documents.length === 0) return;
  const ids = documents.map(({ _id }) => _id);
  // Records first: one that is still being processed then cleans up after itself.
  await deleteDocumentRecords(ids);
  await deleteChunks(ids);
  await Promise.all(documents.map(deleteFile));
}
