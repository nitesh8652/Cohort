import { Tiktoken } from "js-tiktoken/lite";
import o200kBase from "js-tiktoken/ranks/o200k_base";

/**
 * @typedef {import("../../types/document.js").Block} Block
 * @typedef {{ text: string, separator: string, heading: boolean, tokens: number }} Piece
 */

/** Most tokens in a chunk, overlap included. */
export const MAX_TOKENS = 500;

/** A chunk this long may end early to let a heading start the next one. */
const MIN_TOKENS = 300;

/** Most tokens repeated from the end of the previous chunk. */
const OVERLAP_TOKENS = 50;

/** Room for counts that differ slightly once pieces are joined. */
const MARGIN_TOKENS = 10;

/** New text a chunk usually gets: overlap and ending at a paragraph take up the rest. */
const TYPICAL_TOKENS = 400;

/** Longer sentences are divided, so that every piece fits a chunk under MIN_TOKENS. */
const MAX_SENTENCE_TOKENS = 100;

/** Characters per slice of a "word" that is too long, such as encoded data. */
const SLICE_LENGTH = 30;

const tokenizer = new Tiktoken(o200kBase);
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const words = new Intl.Segmenter("en", { granularity: "word" });

/**
 * Count tokens. Cohere's own tokenizer isn't available offline, so this is a
 * close estimate rather than the count it bills.
 * @param {string} text
 * @returns {number}
 */
export function countTokens(text) {
  // The tokenizer slows down sharply on very long unbroken text, so break it up.
  // The empty lists make it read markers like "<|endoftext|>" as plain text.
  return tokenizer.encode(text.replace(/\S{50}/g, "$& "), [], []).length;
}

/** Split text into sentences that keep their trailing space. */
function splitSentences(text) {
  // Line breaks inside a paragraph would count as sentence ends. Same length, so positions still match.
  const flat = text.replaceAll("\n", " ");
  return Array.from(sentences.segment(flat), ({ index, segment }) => text.slice(index, index + segment.length));
}

/** Split text into words, spaces and punctuation, none longer than SLICE_LENGTH characters. */
function splitWords(text) {
  return Array.from(words.segment(text), ({ segment }) => segment).flatMap((word) => {
    if (word.length <= SLICE_LENGTH) return word;
    const characters = Array.from(word);
    const slices = [];
    for (let i = 0; i < characters.length; i += SLICE_LENGTH) slices.push(characters.slice(i, i + SLICE_LENGTH).join(""));
    return slices;
  });
}

/** Divide a sentence between words into parts of at most MAX_SENTENCE_TOKENS. */
function splitLongSentence(sentence) {
  const parts = [];
  let part = "";
  let size = 0;
  for (const word of splitWords(sentence)) {
    const tokens = countTokens(word);
    if (part && size + tokens > MAX_SENTENCE_TOKENS) {
      parts.push(part);
      part = "";
      size = 0;
    }
    part += word;
    size += tokens;
  }
  if (part) parts.push(part);
  return parts;
}

/** Split a paragraph that doesn't fit into sentences. @returns {Piece[]} */
function splitPiece(piece) {
  return splitSentences(piece.text)
    .flatMap((sentence) => (countTokens(sentence) > MAX_SENTENCE_TOKENS ? splitLongSentence(sentence) : sentence))
    .map((text, i) => ({
      text,
      separator: i === 0 ? piece.separator : "",
      heading: false,
      tokens: countTokens(text) + 1,
    }));
}

/** The end of a chunk, repeated in the next: whole sentences if they fit, or else words. */
function overlapOf(text) {
  const take = (parts) => {
    let start = parts.length;
    let size = 0;
    while (start > 0) {
      size += countTokens(parts[start - 1]);
      if (size > OVERLAP_TOKENS) break;
      start--;
    }
    return parts.slice(start).join("").trim();
  };
  return take(splitSentences(text)) || take(splitWords(text));
}

const sumTokens = (pieces) => pieces.reduce((sum, { tokens }) => sum + tokens, 0);
const join = (pieces) => pieces.map(({ separator, text }) => separator + text).join("").trim();

/**
 * Split one page into chunks of about 300 to 500 tokens, each starting with
 * the end of the one before. Chunks end at a paragraph or heading where they
 * can, and otherwise at a sentence. A page with less text is a single chunk.
 * @param {Block[]} blocks Paragraphs and headings of the page.
 * @returns {string[]}
 */
export function chunkPage(blocks) {
  /** @type {Piece[]} */
  let queue = blocks.map(({ text, heading }) => ({ text, heading, separator: "\n\n", tokens: countTokens(text) + 1 }));
  const chunks = [];
  let overlap = "";

  while (queue.length > 0) {
    const limit = MAX_TOKENS - MARGIN_TOKENS - countTokens(overlap);
    const remaining = sumTokens(queue);
    const isLast = remaining <= limit;
    // Share the rest out evenly, so the page doesn't end with a tiny chunk.
    const target = remaining / (1 + Math.ceil((remaining - limit) / TYPICAL_TOKENS));

    const taken = [];
    let size = 0;
    while (queue.length > 0) {
      const [next] = queue;
      if (!isLast && size > 0 && (size >= target || (next.heading && size >= MIN_TOKENS))) break;
      if (size + next.tokens <= limit) {
        taken.push(queue.shift());
        size += next.tokens;
      } else if (size >= MIN_TOKENS) {
        break;
      } else {
        queue = [...splitPiece(next), ...queue.slice(1)];
      }
    }
    // A heading belongs with the text after it.
    while (queue.length > 0 && taken.length > 1 && taken.at(-1).heading) queue.unshift(taken.pop());

    const fresh = join(taken);
    if (!fresh) continue;
    // A paragraph that carries on needs a space; a new one keeps its blank line.
    const separator = taken[0].separator || " ";
    chunks.push(overlap ? overlap + separator + fresh : fresh);
    overlap = overlapOf(fresh);
  }
  return chunks;
}
