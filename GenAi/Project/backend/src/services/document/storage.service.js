import { mkdir, readFile as read, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../../config/env.js";
import { extensionOf, fileTypeOf } from "./fileTypes.js";

/**
 * @typedef {{ _id: import("mongoose").Types.ObjectId, fileName: string }} StoredFile
 */

/** Files are named after the document id, so a user's file name never becomes a path. */
function filePath({ _id, fileName }) {
  fileTypeOf(fileName); // only known extensions
  return path.join(env.UPLOAD_DIR, `${_id}${extensionOf(fileName)}`);
}

/**
 * Save an uploaded file.
 * @param {StoredFile} document
 * @param {Buffer} content
 * @returns {Promise<void>}
 */
export async function saveFile(document, content) {
  await mkdir(env.UPLOAD_DIR, { recursive: true });
  await writeFile(filePath(document), content);
}

/**
 * @param {StoredFile} document
 * @returns {Promise<Buffer | null>} `null` if the file is gone.
 */
export async function readFile(document) {
  try {
    return await read(filePath(document));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Delete a saved file, if it exists.
 * @param {StoredFile} document
 * @returns {Promise<void>}
 */
export async function deleteFile(document) {
  await rm(filePath(document), { force: true });
}
