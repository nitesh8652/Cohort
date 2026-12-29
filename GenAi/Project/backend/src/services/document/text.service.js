import { AppError } from "../../utils/AppError.js";
import { headerText, rowTexts, tableBlock } from "./table.service.js";

/**
 * @typedef {import("../../types/document.js").Block} Block
 * @typedef {import("../../types/document.js").Page} Page
 */

/** Most text read from one file, as compressed text can be far larger than the file. Around 1,000 full pages. */
export const MAX_CHARACTERS = 3_000_000;

export const tooMuchText = () => new AppError(422, "This document has too much text. Please split it up.");

/** A section ends before it gets longer than this, in characters: about a page and a half. */
const SECTION_LENGTH = 4000;

/** A section this long ends early to let a heading start the next one. */
const MIN_SECTION_LENGTH = 1500;

/** Divide a table between rows. Each part gets the column names. */
function divideTable({ table }) {
  const headerLength = headerText(table).length;
  const parts = [];
  let size = Infinity;
  rowTexts(table).forEach((text, i) => {
    if (size + text.length > SECTION_LENGTH) {
      parts.push([]);
      size = headerLength;
    }
    parts.at(-1).push(table.rows[i]);
    size += text.length + 1;
  });
  return parts.map((rows) => tableBlock(table.header, rows));
}

/** Divide a block that is longer than a section, at a line or a space where possible. */
function divide(block) {
  if (block.text.length <= SECTION_LENGTH) return [block];
  if (block.table) return divideTable(block);
  const parts = [];
  let rest = block.text;
  while (rest.length > SECTION_LENGTH) {
    const start = rest.slice(0, SECTION_LENGTH);
    const cut = Math.max(start.lastIndexOf("\n"), start.lastIndexOf(" "));
    const end = cut > 0 ? cut : SECTION_LENGTH;
    parts.push({ ...block, text: rest.slice(0, end) });
    rest = rest.slice(end).trimStart();
  }
  if (rest) parts.push({ ...block, text: rest });
  return parts;
}

/**
 * Group the blocks of a document without pages into numbered sections.
 * @param {Block[]} blocks
 * @returns {Page[]}
 */
export function toSections(blocks) {
  const sections = [];
  let size = 0;
  for (const block of blocks.flatMap(divide)) {
    const full = size + block.text.length > SECTION_LENGTH || (block.heading && size >= MIN_SECTION_LENGTH);
    if (sections.length === 0 || full) {
      sections.push([]);
      size = 0;
    }
    sections.at(-1).push(block);
    size += block.text.length;
  }
  return sections.map((section, i) => ({ pageNumber: i + 1, blocks: section, unit: "section" }));
}

/**
 * Decode a text file: UTF-8, or UTF-16 as saved by some Windows programs.
 * @param {Buffer} content
 * @returns {string | null} `null` when it isn't text.
 */
export function decodeText(content) {
  const isUtf16 = content[0] === 0xff && content[1] === 0xfe;
  try {
    const text = new TextDecoder(isUtf16 ? "utf-16le" : "utf-8", { fatal: true }).decode(content);
    return text.includes("\0") ? null : text;
  } catch {
    return null;
  }
}

const paragraphs = (content) =>
  (decodeText(content) ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[^\S\n]*\n/)
    .map((text) => text.trim())
    .filter(Boolean);

/** @param {Buffer} content @returns {Page[]} */
export const readText = (content) => toSections(paragraphs(content).map((text) => ({ text, heading: false })));

/** Like `readText`, with "# Title" lines as headings. @param {Buffer} content @returns {Page[]} */
export const readMarkdown = (content) =>
  toSections(paragraphs(content).map((text) => ({ text, heading: /^#{1,6} [^\n]+$/.test(text) })));
