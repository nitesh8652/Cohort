import { CohereClient } from "cohere-ai";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";
import { expandRow, toTable } from "./table.service.js";

/**
 * Text recognition for photos and scanned pages, with Cohere Parse. It gives
 * Markdown with tables as HTML, and describes pictures in words.
 *
 * @typedef {import("../../types/document.js").Block} Block
 */

const MODEL = "parse-v5.1";

/** A page takes 1 to 4 seconds. */
const TIMEOUT_SECONDS = 60;

export const cohere = new CohereClient({ token: env.COHERE_KEY });

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text) {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (match, decimal, hex, name) => {
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    if (name) return ENTITIES[name.toLowerCase()] ?? match;
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

/** @returns {Block[]} */
function readTable(html) {
  const rows = [];
  let open = []; // cells that reach into later rows: { column, rows, text, colSpan }
  for (const row of html.split(/<tr\b[^>]*>/i).slice(1)) {
    const cells = [];
    let column = 0;
    const addOpen = () => {
      for (let cell; (cell = open.find((other) => other.column === column && other.rows > 0)); ) {
        cells.push(cell);
        cell.rows--;
        column += cell.colSpan;
      }
    };
    for (const [, attributes, content] of row.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)(?=<\/?t[dhr]\b|<\/t(?:head|body|foot|able)\b|$)/gi)) {
      addOpen();
      const span = (name) => Math.min(Number(new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, "i").exec(attributes)?.[1]) || 1, 100);
      const cell = { text: decodeEntities(content.replace(/<[^>]*>/g, " ")), colSpan: span("colspan") };
      cells.push(cell);
      if (span("rowspan") > 1) open.push({ ...cell, column, rows: span("rowspan") - 1 });
      column += cell.colSpan;
    }
    addOpen();
    open = open.filter((cell) => cell.rows > 0);
    rows.push(expandRow(cells));
  }
  return toTable(rows);
}

/**
 * Turn the recognized Markdown into blocks.
 * @param {string} markdown
 * @returns {Block[]}
 */
export function markdownToBlocks(markdown) {
  return markdown
    .split(/(<table\b[\s\S]*?(?:<\/table>|$))/i)
    .flatMap((part, i) =>
      i % 2
        ? readTable(part)
        : part
            .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, description) => (description ? `[Picture: ${description}]` : ""))
            .split(/\n\s*\n|\n(?=#{1,6} )|(?<=^#{1,6} [^\n]*)\n/m)
            .map((text) => ({ text: text.replace(/^#{1,6} /, "").trim(), heading: /^\s*#{1,6} [^\n]+$/.test(text.trimEnd()) })),
    )
    .filter(({ text }) => /[\p{L}\p{N}]/u.test(text));
}

/**
 * Read the text in an image.
 * @param {Uint8Array} image PNG, JPEG or WebP; it may be sideways.
 * @param {string} mimeType
 * @returns {Promise<Block[]>} Empty when there is nothing in it.
 */
export async function recognize(image, mimeType) {
  let response;
  try {
    response = await cohere.v2.parse(
      {
        model: MODEL,
        document: { type: "image_url", imageUrl: `data:${mimeType};base64,${Buffer.from(image).toString("base64")}` },
        outputFormat: "markdown",
      },
      { timeoutInSeconds: TIMEOUT_SECONDS, maxRetries: 4 },
    );
  } catch (error) {
    console.error("[ocr] failed:", error?.message ?? error);
    if (error?.statusCode === 400 || error?.statusCode === 422) throw new AppError(422, "The image is damaged and could not be read.");
    throw new AppError(502, "The text in the images could not be read right now. Please try uploading it again later.");
  }
  const blocks = response.pages.flatMap(({ markdown }) => markdownToBlocks(markdown?.content ?? ""));
  // Say so, or the model would take a part for the whole page.
  if (response.finishReason === "MAX_TOKENS") blocks.push({ text: "[The rest of this page was too long to read.]", heading: false });
  return blocks;
}

/** Reader for one type of image file, which counts as a document of one page. */
export const imageReader = (mimeType) =>
  async function* readImage(content) {
    yield { pageNumber: 1, blocks: await recognize(content, mimeType) };
  };
