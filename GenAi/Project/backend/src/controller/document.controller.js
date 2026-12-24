import mongoose from "mongoose";
import { createDocument, findDocumentByIdForUser } from "../DAO/document.dao.js";
import { processDocument } from "../services/document/ingest.service.js";
import { deleteFile, saveFile } from "../services/document/storage.service.js";
import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";

/** What a client sees of a document. */
const toResponse = ({ id, fileName, mimeType, size, status, error, pageCount, chunkCount, createdAt }) => ({
  id, fileName, mimeType, size, status, error, pageCount, chunkCount, createdAt,
});

/**
 * `POST /documents` — save the file and its record, then process it in the
 * background. The client follows the status with `GET /documents/:documentId`.
 */
export async function uploadDocument(req, res) {
  const { originalname, mimetype, size, buffer } = req.file;
  const _id = new mongoose.Types.ObjectId();

  await saveFile(_id, buffer);
  let document;
  try {
    document = await createDocument({ _id, user: req.user.id, fileName: originalname, mimeType: mimetype, size });
  } catch (error) {
    await deleteFile(_id); // don't leave a file nobody owns
    throw error;
  }

  sendSuccess(res, 202, "Document uploaded and processing", { document: toResponse(document) });
  void processDocument(document, buffer);
}

/** `GET /documents/:documentId` — a document's details and status. */
export async function getDocument(req, res) {
  const document = await findDocumentByIdForUser(req.params.documentId, req.user.id);
  if (!document) throw new AppError(404, "Document not found");
  return sendSuccess(res, 200, "Document fetched", { document: toResponse(document) });
}
