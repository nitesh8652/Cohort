import mongoose from "mongoose";
import { detachDocument } from "../DAO/conversation.dao.js";
import { createDocument, findDocumentByIdForUser } from "../DAO/document.dao.js";
import { deleteDocuments } from "../services/document/attachment.service.js";
import { fileTypeOf } from "../services/document/fileTypes.js";
import { processDocument } from "../services/document/ingest.service.js";
import { deleteFile, readFile, saveFile } from "../services/document/storage.service.js";
import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";

/** What a client sees of a document. */
export const toDocumentResponse = ({ _id, fileName, mimeType, size, status, error, unit, pageCount, chunkCount, createdAt }) => ({
  id: String(_id), fileName, mimeType, size, status, error, unit, pageCount, chunkCount, createdAt,
});

/**
 * `POST /documents` — save the file and its record, then process it in the
 * background. The client follows the status with `GET /documents/:documentId`.
 */
export async function uploadDocument(req, res) {
  const { originalname: fileName, size, buffer } = req.file;
  const _id = new mongoose.Types.ObjectId();
  const { mimeType } = fileTypeOf(fileName);

  await saveFile({ _id, fileName }, buffer);
  let document;
  try {
    document = await createDocument({ _id, user: req.user.id, fileName, mimeType, size });
  } catch (error) {
    await deleteFile({ _id, fileName }); // don't leave a file nobody owns
    throw error;
  }

  sendSuccess(res, 202, "Document uploaded and processing", { document: toDocumentResponse(document) });
  void processDocument(document, buffer);
}

async function findOwnDocument(req) {
  const document = await findDocumentByIdForUser(req.params.documentId, req.user.id);
  if (!document) throw new AppError(404, "Document not found");
  return document;
}

/** `GET /documents/:documentId` — a document's details and status. */
export async function getDocument(req, res) {
  return sendSuccess(res, 200, "Document fetched", { document: toDocumentResponse(await findOwnDocument(req)) });
}

/** `GET /documents/:documentId/file` — the original file. */
export async function downloadDocument(req, res) {
  const document = await findOwnDocument(req);
  const content = await readFile(document);
  if (!content) throw new AppError(404, "The file is no longer available");
  // As an attachment with a fixed type, so the browser never runs it as a page of this site.
  res.attachment(document.fileName);
  res.type(document.mimeType);
  res.set("X-Content-Type-Options", "nosniff");
  res.send(content);
}

/** `DELETE /documents/:documentId` — delete a document, also from the chat it is in. */
export async function removeDocument(req, res) {
  const document = await findOwnDocument(req);
  await detachDocument(document._id);
  await deleteDocuments([document]);
  return sendSuccess(res, 200, "Document deleted");
}
