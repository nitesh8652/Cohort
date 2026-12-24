import { Router } from "express";
import { getDocument, uploadDocument } from "../controller/document.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { uploadRateLimit } from "../middleware/rateLimit.middleware.js";
import { uploadPdf } from "../middleware/upload.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { documentIdValidator } from "../validators/document.validator.js";

/**
 * Document routes, mounted at `/api/v1/documents`. All need a Bearer access token.
 * - `POST /`            — upload a PDF (multipart field `file`, at most 3 MB)
 * - `GET  /:documentId` — details and processing status
 */
const router = Router();

router.post("/", authenticate, uploadRateLimit, uploadPdf, uploadDocument);
router.get("/:documentId", authenticate, documentIdValidator, validate, getDocument);

export default router;
