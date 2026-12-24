import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../../config/env.js";

/** Files are named after the document id, so a user's file name never becomes a path. */
const filePath = (documentId) => path.join(env.UPLOAD_DIR, `${documentId}.pdf`);

/**
 * Save an uploaded file.
 * @param {import("mongoose").Types.ObjectId} documentId
 * @param {Buffer} content
 * @returns {Promise<void>}
 */
export async function saveFile(documentId, content) {
  await mkdir(env.UPLOAD_DIR, { recursive: true });
  await writeFile(filePath(documentId), content);
}

/**
 * Delete a saved file, if it exists.
 * @param {import("mongoose").Types.ObjectId} documentId
 * @returns {Promise<void>}
 */
export async function deleteFile(documentId) {
  await rm(filePath(documentId), { force: true });
}
