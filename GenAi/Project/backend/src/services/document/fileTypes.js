import path from "node:path";
import { AppError } from "../../utils/AppError.js";
import { readDocx } from "./docx.service.js";
import { imageReader } from "./ocr.service.js";
import { readPages } from "./pdf.service.js";
import { readPptx } from "./pptx.service.js";
import { decodeCsv, readCsv, readXlsx } from "./spreadsheet.service.js";
import { decodeText, readMarkdown, readText } from "./text.service.js";

/**
 * Everything that differs between the kinds of file a user can upload.
 * @typedef {Object} FileType
 * @property {string} mimeType Stored with the document and sent with the file.
 * @property {string[]} [otherMimeTypes] Also sent by some browsers.
 * @property {number} [maxBytes] When larger than DEFAULT_MAX_BYTES.
 * @property {(content: Buffer) => boolean} matches Whether the content looks like this type.
 * @property {(content: Buffer) => AsyncIterable<Page> | Iterable<Page>} read
 *
 * @typedef {import("../../types/document.js").Page} Page
 */

const MB = 1024 * 1024;

/** Largest file of most types. */
export const DEFAULT_MAX_BYTES = 2 * MB;

/** Scans and photos are larger than text. */
const SCAN_MAX_BYTES = 10 * MB;

/** Largest file of any type. */
export const MAX_FILE_BYTES = SCAN_MAX_BYTES;

// Readers allow some bytes before the header, so look for it near the start.
const isPdf = (content) => content.subarray(0, 1024).includes("%PDF-");

/** Office files are zip archives. Password-protected ones are not. */
const isZip = (content) => content.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));

const isText = (content) => decodeText(content) !== null;

const startsWith = (...bytes) => (content) => content.subarray(0, bytes.length).equals(Buffer.from(bytes));

/** @returns {FileType} */
const image = (mimeType, matches) => ({ mimeType, maxBytes: SCAN_MAX_BYTES, matches, read: imageReader(mimeType) });

const JPEG = image("image/jpeg", startsWith(0xff, 0xd8, 0xff));

/** @type {Record<string, FileType>} */
const FILE_TYPES = {
  ".pdf": { mimeType: "application/pdf", maxBytes: SCAN_MAX_BYTES, matches: isPdf, read: readPages },
  ".docx": {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    matches: isZip,
    read: readDocx,
  },
  ".pptx": {
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    matches: isZip,
    read: readPptx,
  },
  ".xlsx": {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    matches: isZip,
    read: readXlsx,
  },
  ".csv": {
    mimeType: "text/csv",
    // Windows calls it an Excel file when Excel is installed.
    otherMimeTypes: ["application/vnd.ms-excel", "application/csv", "text/plain"],
    matches: (content) => decodeCsv(content) !== null,
    read: readCsv,
  },
  ".txt": { mimeType: "text/plain", matches: isText, read: readText },
  ".md": { mimeType: "text/markdown", otherMimeTypes: ["text/plain", "text/x-markdown"], matches: isText, read: readMarkdown },
  ".jpg": JPEG,
  ".jpeg": JPEG,
  ".png": image("image/png", startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
  ".webp": image("image/webp", (content) => content.toString("latin1", 0, 4) === "RIFF" && content.toString("latin1", 8, 12) === "WEBP"),
};

/** Formats that can't be read, with the one to save them as. HEIC is what iPhones take photos in. */
const OTHER_FORMATS = { ".doc": ".docx", ".ppt": ".pptx", ".xls": ".xlsx", ".heic": ".jpg", ".heif": ".jpg", ".tif": ".pdf", ".tiff": ".pdf" };

/** Sent when the browser doesn't know a type, e.g. .docx on a computer without Office. */
const UNKNOWN_MIME_TYPES = ["", "application/octet-stream"];

/** Lower-case extension of a file name, with its dot. */
export const extensionOf = (fileName) => path.extname(fileName).toLowerCase();

/**
 * @param {string} fileName
 * @returns {FileType}
 * @throws {AppError} When files of this type are not supported.
 */
export function fileTypeOf(fileName) {
  const extension = extensionOf(fileName);
  if (Object.hasOwn(FILE_TYPES, extension)) return FILE_TYPES[extension];
  const instead = Object.hasOwn(OTHER_FORMATS, extension) && OTHER_FORMATS[extension];
  throw new AppError(
    415,
    instead
      ? `${extension} files are not supported. Save it as ${instead} and upload that.`
      : "Only PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), .csv, .txt, .md, .jpg, .png and .webp files are supported",
  );
}

/** Whether a browser may report this MIME type for the file type. */
export const acceptsMimeType = ({ mimeType, otherMimeTypes = [] }, reported) =>
  [mimeType, ...otherMimeTypes, ...UNKNOWN_MIME_TYPES].includes(reported);
