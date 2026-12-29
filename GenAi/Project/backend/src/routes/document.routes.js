import { Router } from "express";
import { downloadDocument, getDocument, removeDocument, uploadDocument } from "../controller/document.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { uploadRateLimit } from "../middleware/rateLimit.middleware.js";
import { uploadFile } from "../middleware/upload.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { documentIdValidator } from "../validators/document.validator.js";

/**
 * Document routes, mounted at `/api/v1/documents`. All need a Bearer access token.
 * - `POST   /`                 — upload a file (multipart field `file`, at most 2 MB, or 10 MB for PDFs and images)
 * - `GET    /:documentId`      — details and processing status
 * - `GET    /:documentId/file` — the original file
 * - `DELETE /:documentId`      — delete it, also from the chat it is in
 */
const router = Router();

router.post("/", authenticate, uploadRateLimit, uploadFile, uploadDocument);
router.get("/:documentId", authenticate, documentIdValidator, validate, getDocument);
router.get("/:documentId/file", authenticate, documentIdValidator, validate, downloadDocument);
router.delete("/:documentId", authenticate, documentIdValidator, validate, removeDocument);

export default router;
