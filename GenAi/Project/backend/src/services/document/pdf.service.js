import { getDocumentProxy } from "unpdf";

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
 * @returns {Block[]}
 */
function toBlocks(lines) {
  const body = bodyHeight(lines);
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

/**
 * Read a PDF one page at a time.
 * @param {Buffer} content
 * @returns {AsyncGenerator<{ pageNumber: number, blocks: Block[] }>} Every page in order, including empty ones.
 * @throws {Error} `PasswordException` or `InvalidPDFException` (by `name`) when the file can't be opened.
 */
export async function* readPages(content) {
  // A copy, because PDF.js takes over the memory it is given.
  const pdf = await getDocumentProxy(new Uint8Array(content), { verbosity: 0 });
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const { items } = await page.getTextContent();
      page.cleanup();
      yield { pageNumber, blocks: toBlocks(toLines(items)) };
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
}
