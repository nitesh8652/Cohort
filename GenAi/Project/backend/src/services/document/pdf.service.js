import { getDocumentProxy, inspectPages, renderPageAsImage } from "unpdf";
import { AppError } from "../../utils/AppError.js";
import { recognize } from "./ocr.service.js";
import { findTables } from "./pdfTable.service.js";

/**
 * @typedef {import("../../types/document.js").Block} Block
 * @typedef {{ text: string, y: number, height: number }} Line
 */

/** Text this much taller than the page's body text is a heading. */
const HEADING_RATIO = 1.15;

/** Longer text is not a heading, whatever its size. */
const MAX_HEADING_LENGTH = 200;

/** A gap this much larger than the page's normal line spacing starts a paragraph. */
const PARAGRAPH_GAP_RATIO = 1.3;

/** A page with less text than this, in characters, may be a scan. Some have a typed stamp or page number. */
const MIN_TEXT_LENGTH = 200;

/** Part of a page that images must cover for it to be a scan. */
const MIN_IMAGE_COVERAGE = 0.3;

/** Most scanned pages in one file, as each is a paid request. */
const MAX_SCANNED_PAGES = 100;

/** Pages read ahead while waiting for text recognition. */
const PARALLEL_PAGES = 4;

/** Longest side of a scanned page in pixels: about 180 dots per inch for A4. */
const SCAN_PIXELS = 2100;

/**
 * Join a page's text items into lines.
 * @returns {Line[]}
 */
function toLines(items) {
  const lines = [];
  let line = null;
  for (const { str, transform, height, hasEOL } of items) {
    if (str) {
      line ??= { text: "", y: transform[5], height: 0 };
      line.text += str;
      if (str.trim()) line.height = Math.max(line.height, height);
    }
    if (hasEOL && line) {
      lines.push(line);
      line = null;
    }
  }
  if (line) lines.push(line);
  return lines
    .map((l) => ({ ...l, text: l.text.replace(/[\s\p{Cc}]+/gu, " ").trim() }))
    .filter((l) => l.text);
}

/** Height of most of the page's text. */
function bodyHeight(lines) {
  const lengths = new Map();
  for (const { text, height } of lines) {
    const key = Math.round(height * 2) / 2;
    lengths.set(key, (lengths.get(key) ?? 0) + text.length);
  }
  return [...lengths].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/**
 * Group a page's lines into paragraphs and headings. A PDF stores only
 * positioned text, so both are worked out from line spacing and text size.
 * @param {Line[]} lines
 * @param {number} body Height of the page's body text.
 * @returns {Block[]}
 */
function toBlocks(lines, body) {
  const isHeading = (line) => line.height > body * HEADING_RATIO && line.text.length <= MAX_HEADING_LENGTH;

  // Zero or negative gaps are table cells and new columns, not line spacing.
  const gaps = lines.slice(1).map((line, i) => lines[i].y - line.y);
  const spacings = gaps.filter((gap) => gap > 0).sort((a, b) => a - b);
  const normalGap = Math.max(spacings[Math.floor(spacings.length / 4)] ?? 0, body);

  const blocks = [];
  lines.forEach((line, i) => {
    const heading = isHeading(line);
    const block = blocks.at(-1);
    const lineHeight = heading ? line.height : 0; // large text is spaced further apart
    const newBlock =
      !block || block.heading !== heading || gaps[i - 1] > Math.max(normalGap, lineHeight) * PARAGRAPH_GAP_RATIO;
    if (newBlock) blocks.push({ text: line.text, heading });
    else block.text += `\n${line.text}`;
  });
  return blocks;
}

/** Blocks of a page in reading order, with its tables in between. @returns {Block[]} */
function readItems(items) {
  const body = bodyHeight(toLines(items));
  const tables = findTables(items);
  const blocks = [];
  let text = []; // items since the last table
  const endText = () => {
    blocks.push(...toBlocks(toLines(text), body));
    text = [];
  };
  items.forEach((item, index) => {
    const table = tables.find(({ indexes }) => indexes.has(index));
    if (!table) return text.push(item);
    if (text.length > 0) endText();
    blocks.push(...table.blocks);
    table.blocks = []; // only once, where it starts
  });
  endText();
  return blocks;
}

const textLength = (blocks) => blocks.reduce((sum, { text }) => sum + text.replace(/\s/g, "").length, 0);

async function isScan(pdf, pageNumber, blocks) {
  if (textLength(blocks) >= MIN_TEXT_LENGTH) return false;
  const { pages } = await inspectPages(pdf, { pages: [pageNumber] });
  return pages[0].imageCoverage >= MIN_IMAGE_COVERAGE;
}

/** Draw a page as a JPEG. */
async function renderPage(pdf, pageNumber) {
  const { width, height } = (await pdf.getPage(pageNumber)).getViewport({ scale: 1 });
  return renderPageAsImage(pdf, pageNumber, {
    canvasImport: () => import("@napi-rs/canvas"),
    scale: SCAN_PIXELS / Math.max(width, height),
    format: "jpeg",
    quality: 0.85,
  });
}

/**
 * Read a PDF one page at a time. Scanned pages go through text recognition.
 * @param {Buffer} content
 * @returns {AsyncGenerator<{ pageNumber: number, blocks: Block[] }>} Every page in order, including empty ones.
 * @throws {Error} `PasswordException` or `InvalidPDFException` (by `name`) when the file can't be opened.
 */
export async function* readPages(content) {
  // A copy, because PDF.js takes over the memory it is given.
  const pdf = await getDocumentProxy(new Uint8Array(content), { verbosity: 0 });
  const waiting = []; // pages in order, some still being recognized
  let scans = 0;
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const { items } = await page.getTextContent();
      const blocks = readItems(items);
      let result = { pageNumber, blocks };
      if (await isScan(pdf, pageNumber, blocks)) {
        if (++scans > MAX_SCANNED_PAGES) {
          throw new AppError(422, `This PDF has more than ${MAX_SCANNED_PAGES} scanned pages. Please split it up.`);
        }
        const image = await renderPage(pdf, pageNumber);
        result = recognize(image, "image/jpeg").then((found) => ({
          pageNumber,
          blocks: textLength(found) >= textLength(blocks) ? found : blocks,
        }));
        result.catch(() => {}); // thrown below, when it is this page's turn
      }
      page.cleanup();
      waiting.push(result);
      if (waiting.length >= PARALLEL_PAGES) yield await waiting.shift();
    }
    while (waiting.length > 0) yield await waiting.shift();
  } finally {
    await pdf.loadingTask.destroy();
  }
}
