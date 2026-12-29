/**
 * Citations in replies. The model marks a claim with the number of an excerpt,
 * like [2] or [1, 3], and the server knows which page each number stands for.
 * The frontend has the same rules in features/chat/lib/citations.js.
 * @typedef {import("../types/conversation.js").Source} Source
 */

const CITATION = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\](?!\()/g;

/** Code, where [1] is an index and not a citation. */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;

const UNIT_LABELS = { page: "p.", slide: "slide", section: "section" };

/** "p. 3", "slide 3" or "section 3". */
export const pageLabel = ({ unit, pageNumber }) => `${UNIT_LABELS[unit] ?? UNIT_LABELS.page} ${pageNumber}`;

/** Call `replace(match, numbers)` for each citation outside code. */
function replaceCitations(text, replace) {
  return text
    .split(CODE)
    .map((part, i) => (i % 2 ? part : part.replace(CITATION, (match, list) => replace(match, list.split(",").map(Number)))))
    .join("");
}

/**
 * The sources a reply really cites. Numbers the model made up match none.
 * @param {string} text
 * @param {Source[]} sources
 * @returns {Source[]}
 */
export function citedSources(text, sources) {
  const cited = new Set();
  replaceCitations(text, (match, numbers) => {
    numbers.forEach((number) => cited.add(number));
    return match;
  });
  return sources.filter(({ number }) => cited.has(number));
}

/**
 * An old reply as the chat model gets it: without citations. Their numbers now
 * mean something else, and written-out pages would be copied into new replies,
 * where the app can't check or link them.
 * @param {{ content: string, sources?: Source[] }} message
 * @returns {string}
 */
export function withoutCitations({ content, sources }) {
  if (!sources?.length) return content;
  const known = new Set(sources.map(({ number }) => number));
  // The marker goes with the space before it: "30 days [1]." becomes "30 days."
  return replaceCitations(content, (match, numbers) => (numbers.some((n) => known.has(n)) ? "\0" : match)).replace(/[^\S\n]*\0/g, "");
}

/**
 * A message's text with [1] written out as (report.pdf, p. 3). Numbers start
 * again with each reply, so they mean nothing outside it.
 * @param {{ content: string, sources?: Source[] }} message
 * @returns {string}
 */
export function readableContent({ content, sources }) {
  if (!sources?.length) return content;
  return replaceCitations(content, (match, numbers) => {
    const cited = sources.filter(({ number }) => numbers.includes(number));
    const labels = new Set(cited.map((source) => `${source.fileName}, ${pageLabel(source)}`));
    return labels.size > 0 ? `(${[...labels].join("; ")})` : match;
  });
}
