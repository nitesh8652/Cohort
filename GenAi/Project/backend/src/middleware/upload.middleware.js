import multer from "multer";
import { AppError } from "../utils/AppError.js";

const MAX_FILE_MB = 3;

/** Largest document accepted, in bytes. A file of exactly this size is allowed. */
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;

/** Form field that holds the document. */
const FIELD = "file";

const PDF_MIME_TYPE = "application/pdf";

const notPdf = () => {
  const message = "Only PDF files are supported";
  return new AppError(415, message, [{ field: FIELD, message }]);
};

const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
  defParamCharset: "utf8", // otherwise names like "résumé.pdf" are garbled
  fileFilter: (_req, file, done) => {
    const isPdf = file.mimetype === PDF_MIME_TYPE && /\.pdf$/i.test(file.originalname);
    if (isPdf) done(null, true);
    else done(notPdf());
  },
}).single(FIELD);

/** Turn an upload error into one the error middleware can show. */
function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error.code === "LIMIT_FILE_SIZE") {
    const message = `File must be at most ${MAX_FILE_MB} MB`;
    return new AppError(413, message, [{ field: FIELD, message }]);
  }
  if (error instanceof multer.MulterError) {
    return new AppError(400, `Send one document in the "${FIELD}" field and nothing else`);
  }
  // Files are kept in memory, so what is left is a malformed or cut-off request.
  return new AppError(400, "The upload could not be read");
}

/**
 * Accept one PDF of at most 3 MB as `req.file`. The browser only guesses the
 * type from the name, so the content must start like a PDF too.
 * @type {import("express").RequestHandler}
 */
export function uploadPdf(req, res, next) {
  receive(req, res, (error) => {
    if (error) return next(toAppError(error));
    if (!req.file) {
      return next(new AppError(422, "Validation failed", [{ field: FIELD, message: "File is required" }]));
    }
    // Readers allow some bytes before the header, so look for it near the start.
    if (!req.file.buffer.subarray(0, 1024).includes("%PDF-")) return next(notPdf());
    next();
  });
}
