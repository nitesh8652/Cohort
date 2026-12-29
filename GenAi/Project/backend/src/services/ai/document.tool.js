import { tool } from "langchain";
import { z } from "zod";
import { getChunksInPages } from "../../DAO/document.dao.js";
import { findChunks } from "../document/search.service.js";

/**
 * Tools for the files attached to a chat. `userId`, `documents` and `sources`
 * come from the run config, so the model can't reach any other file. Each
 * excerpt it gets is added to `sources` under the number it should cite.
 */

/** Excerpts returned by one search: about 4,000 tokens. */
const MAX_MATCHES = 8;

/** Chunks returned by one read: at most about 10,000 tokens. */
const MAX_READ = 20;

/** Length of the preview kept with a source. */
const PREVIEW_LENGTH = 300;

/** Files are called A, B, C to the model, as numbers would look like citations. */
export const fileLetter = (index) => String.fromCharCode(65 + index);

/**
 * Say in a message which files came with it. Without this, "summarize it"
 * reaches the model as if nothing was attached, and it asks what to summarize.
 * @param {string} content
 * @param {{ fileName: string }[]} files
 * @returns {string}
 */
export const withFileNote = (content, files) =>
  files.length === 0 ? content : `[Attached to this message: ${files.map(({ fileName }) => JSON.stringify(fileName)).join(", ")}]\n\n${content}`;

/** Number a chunk as a source, reusing its number if the model already has it. */
function addSource(sources, chunk) {
  const known = sources.find(({ chunkId }) => chunkId === String(chunk._id));
  if (known) return known.number;
  const number = sources.length + 1;
  sources.push({
    number,
    chunkId: String(chunk._id),
    document: chunk.document,
    fileName: chunk.fileName,
    unit: chunk.unit ?? "page",
    pageNumber: chunk.pageNumber,
    excerpt: chunk.text.slice(0, PREVIEW_LENGTH),
  });
  return number;
}

const CITE_REMINDER = "Cite these only by number, like [1]. The app turns the number into a link to the page.";

const formatChunks = (chunks, sources) =>
  `${chunks
    .map((chunk) =>
      JSON.stringify({
        cite: `[${addSource(sources, chunk)}]`,
        file: chunk.fileName,
        [chunk.unit ?? "page"]: chunk.pageNumber,
        text: chunk.text,
      }),
    )
    .join("\n")}\n${CITE_REMINDER}`;

export const searchDocuments = tool(
  async ({ query }, config) => {
    const { userId, documents, sources } = config.configurable;
    const chunks = await findChunks(query, {
      userId,
      documentIds: documents.map(({ _id }) => _id),
      limit: MAX_MATCHES,
      signal: config.signal,
    });
    if (chunks.length === 0) {
      return "The search index has nothing for these files yet, as they were only just added. Use readDocumentPages instead.";
    }
    return formatChunks(chunks, sources);
  },
  {
    name: "searchDocuments",
    description: `Search the files attached to this chat, by meaning and by exact words. Returns the closest excerpts with their page numbers.
They are the closest there are, not always relevant: check that they answer the question.
For a question with several parts, search once for each part.`,
    schema: z.object({
      query: z
        .string()
        .min(1)
        .describe('What to look for, as a complete phrase that makes sense without the chat: "notice period for tenants", not "how long is it". Write names, codes and numbers exactly as the user did'),
    }),
  },
);

export const readDocumentPages = tool(
  async ({ file, from, to }, config) => {
    const { userId, documents, sources } = config.configurable;
    const document = documents[file.trim().toUpperCase().charCodeAt(0) - 65];
    if (!document) return `There is no file ${file}. The files are ${documents.map((_, i) => fileLetter(i)).join(", ")}.`;

    const unit = document.unit ?? "page";
    if (from > document.pageCount) return `${document.fileName} has only ${document.pageCount} ${unit}s.`;

    const found = await getChunksInPages(document._id, userId, { from, to: Math.max(from, to), limit: MAX_READ + 1 });
    if (found.length === 0) return `There is no text there.`;
    if (found.length <= MAX_READ) return formatChunks(found, sources);

    // Stop at the end of a page, unless a single page is too long by itself.
    const next = found[MAX_READ].pageNumber;
    const whole = found.filter(({ pageNumber }) => pageNumber < next);
    if (whole.length > 0) {
      return `${formatChunks(whole, sources)}\nStopped before ${unit} ${next}. Call again from there to read on.`;
    }
    return `${formatChunks(found.slice(0, MAX_READ), sources)}\nThe rest of ${unit} ${next} is left out. Use searchDocuments to find something in it.`;
  },
  {
    name: "readDocumentPages",
    description: `Read part of a file attached to this chat, in order. Use it to summarize a file or for a question about specific pages.
Long ranges are returned in parts.`,
    schema: z.object({
      file: z.string().min(1).describe("Letter of the file, as listed in your instructions"),
      from: z.number().int().min(1).describe("First page, slide or section"),
      to: z.number().int().min(1).describe("Last page, slide or section"),
    }),
  },
);
