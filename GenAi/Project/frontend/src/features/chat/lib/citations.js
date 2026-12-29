/**
 * Citations in replies: [2] or [1, 3] refer to the numbers of the message's
 * `sources`. The backend has the same rules in src/utils/citations.js.
 *
 * @typedef {Object} Source
 * @property {number} number
 * @property {string} document  Document id.
 * @property {string} fileName
 * @property {"page" | "slide" | "section"} unit
 * @property {number} pageNumber
 * @property {string} excerpt   Start of the cited text.
 */

const CITATION = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\](?!\()/g;

/** Code, where [1] is an index and not a citation. */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;

const UNIT_LABELS = { page: "p.", slide: "slide", section: "section" };

const parseNumbers = (list) => list.split(",").map(Number);

/** "p. 3", "slide 3" or "section 3". @param {Source} source */
export const pageLabel = ({ unit, pageNumber }) => `${UNIT_LABELS[unit] ?? UNIT_LABELS.page} ${pageNumber}`;

/** Sources with the given numbers, once for each page. */
export function sourcesFor(numbers, sources) {
  const byPage = new Map();
  for (const source of sources) {
    const key = `${source.document} ${source.pageNumber}`;
    if (numbers.includes(source.number) && !byPage.has(key)) byPage.set(key, source);
  }
  return [...byPage.values()];
}

/** The pages a reply cites, by file and page. @returns {Source[]} */
export function citedPages(content, sources = []) {
  const numbers = content
    .split(CODE)
    .filter((_, i) => i % 2 === 0)
    .flatMap((part) => [...part.matchAll(CITATION)].flatMap(([, list]) => parseNumbers(list)));
  return sourcesFor(numbers, sources).sort(
    (a, b) => a.fileName.localeCompare(b.fileName) || a.pageNumber - b.pageNumber,
  );
}

/** A reply with [1] written out as (report.pdf, p. 3), for use outside the app. */
export function readableContent(content, sources = []) {
  if (sources.length === 0) return content;
  return content
    .split(CODE)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(CITATION, (match, list) => {
            const cited = sourcesFor(parseNumbers(list), sources);
            return cited.length > 0 ? `(${cited.map((s) => `${s.fileName}, ${pageLabel(s)}`).join("; ")})` : match;
          }),
    )
    .join("");
}

/** Remark plugin: turn [1] in text into a <cite>. Code is not text, and links are left alone. */
export function remarkCitations() {
  const visit = (node) => {
    if (!node.children || node.type === "link" || node.type === "linkReference") return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== "text") {
        visit(child);
        return child;
      }
      const parts = [];
      let end = 0;
      for (const match of child.value.matchAll(CITATION)) {
        if (match.index > end) parts.push({ type: "text", value: child.value.slice(end, match.index) });
        parts.push({
          type: "citation",
          data: { hName: "cite", hProperties: { dataNumbers: match[1] }, hChildren: [{ type: "text", value: match[0] }] },
        });
        end = match.index + match[0].length;
      }
      if (parts.length === 0) return child;
      if (end < child.value.length) parts.push({ type: "text", value: child.value.slice(end) });
      return parts;
    });
  };
  return visit;
}
