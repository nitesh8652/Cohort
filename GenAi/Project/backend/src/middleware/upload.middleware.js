import multer from "multer";
import { acceptsMimeType, DEFAULT_MAX_BYTES, fileTypeOf, MAX_FILE_BYTES } from "../services/document/fileTypes.js";
import { AppError } from "../utils/AppError.js";

/** Form field that holds the document. */
const FIELD = "file";

const unsupported = (message) => new AppError(415, message, [{ field: FIELD, message }]);

const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
  defParamCharset: "utf8", // otherwise names like "résumé.pdf" are garbled
  fileFilter: (_req, file, done) => {
    try {
      const type = fileTypeOf(file.originalname);
      if (!acceptsMimeType(type, file.mimetype)) throw unsupported("The file's type doesn't match its name");
      done(null, true);
    } catch (error) {
      done(unsupported(error.message));
    }
  },
}).single(FIELD);

const tooLarge = (maxBytes) => {
  const message = `File must be at most ${maxBytes / 1024 / 1024} MB`;
  return new AppError(413, message, [{ field: FIELD, message }]);
};

/** Turn an upload error into one the error middleware can show. */
function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error.code === "LIMIT_FILE_SIZE") return tooLarge(MAX_FILE_BYTES);
  if (error instanceof multer.MulterError) {
    return new AppError(400, `Send one document in the "${FIELD}" field and nothing else`);
  }
  // Files are kept in memory, so what is left is a malformed or cut-off request.
  return new AppError(400, "The upload could not be read");
}

/**
 * Accept one document as `req.file`, of exactly the largest size for its type at most. The browser only guesses the
 * type from the name, so the content must look right too.
 * @type {import("express").RequestHandler}
 */
export function uploadFile(req, res, next) {
  receive(req, res, (error) => {
    if (error) return next(toAppError(error));
    if (!req.file) {
      return next(new AppError(422, "Validation failed", [{ field: FIELD, message: "File is required" }]));
    }
    const { maxBytes = DEFAULT_MAX_BYTES, matches } = fileTypeOf(req.file.originalname);
    if (req.file.size > maxBytes) return next(tooLarge(maxBytes));
    if (!matches(req.file.buffer)) {
      return next(unsupported("This file is damaged, password protected, or not what its name says"));
    }
    next();
  });
}
