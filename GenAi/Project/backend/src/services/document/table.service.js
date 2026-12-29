/**
 * Tables, as they come out of PDF, Word, PowerPoint and recognized scans. A
 * table stays one block with its rows apart, so that chunking can repeat the
 * column names and keep each row whole.
 *
 * @typedef {import("../../types/document.js").Block} Block
 */

/** Cell without a value. Said in words, or the model may take the next cell's value for it. */
const BLANK = "(blank)";

/** Titles above the column names, such as "Revenue in millions", that are repeated with them. */
const MAX_TITLE_ROWS = 2;

export const clean = (text) => text.replace(/\s+/g, " ").trim();

/** Whether text is an amount, so not a column name. Years are: "Region, 2025, 2026". */
export const isAmount = (text) => /^[^\p{L}\d]*\d[\d.,\s]*[^\p{L}\d]*$/u.test(text) && !/^(19|20)\d\d$/.test(text);

const filled = (row) => row.filter(Boolean);

/** One wide cell gives the same text in every column. */
const isMerged = (row) => row.length > 1 && row[0] !== "" && row.every((cell) => cell === row[0]);

/** How many rows at the top hold the column names. */
function countHeaderRows(rows) {
  const index = rows.findIndex((row) => filled(row).length > 1 && !isMerged(row));
  if (index < 0 || index > MAX_TITLE_ROWS || rows[index].some(isAmount)) return 0;
  // "2024 | 2024" from a wide cell has narrower names below: "Q1 | Q2".
  const hasGroups = rows[index].some((cell, i, row) => cell && cell === row[i + 1]);
  const next = rows[index + 1];
  return hasGroups && next && filled(next).length > 1 && !next.some(isAmount) ? index + 2 : index + 1;
}

function rowText(row, hasHeader) {
  if (isMerged(row)) return row[0];
  return clean(row.map((cell) => cell || (hasHeader ? BLANK : "")).join(" | "));
}

/** The column names as text, "" if there are none. */
export const headerText = ({ header }) => header.map((row) => rowText(row, false)).join("\n");

/** Rows as text: "Profit | (blank) | 22". */
export const rowTexts = ({ header, rows }) => rows.map((row) => rowText(row, header.length > 0));

/** A row that makes sense by itself: "Item: Profit; 2024: (blank); 2025: 22". */
export function labelledRow({ header }, row) {
  if (header.length === 0 || isMerged(row)) return rowText(row, false);
  const names = header.filter((cells) => !isMerged(cells) && filled(cells).length > 1);
  return row
    .map((cell, i) => {
      const label = [...new Set(names.map((cells) => cells[i]).filter(Boolean))].join(" ");
      return `${label || `Column ${i + 1}`}: ${cell || BLANK}`;
    })
    .join("; ");
}

/**
 * @param {string[][]} header
 * @param {string[][]} rows
 * @returns {Block}
 */
export function tableBlock(header, rows) {
  const table = { header, rows };
  return { text: [headerText(table), ...rowTexts(table)].filter(Boolean).join("\n"), heading: false, table };
}

/**
 * Turn rows of cells into blocks.
 * @param {string[][]} rows
 * @param {{ headerRows?: number, header?: string[][] }} [options] Rows known to hold the column names, or
 *        those of the part before when a table continues. Otherwise they are worked out.
 * @returns {Block[]}
 */
export function toTable(rows, { headerRows, header } = {}) {
  const width = Math.max(0, ...rows.map((row) => row.length), ...(header ?? []).map((row) => row.length));
  const full = rows.map((row) => Array.from({ length: width }, (_, i) => clean(row[i] ?? ""))).filter((row) => row.some(Boolean));
  if (full.length === 0) return [];
  // A frame around text rather than a table.
  if (width === 1) return full.map(([text]) => ({ text, heading: false }));
  if (header) return [tableBlock(header, full)];
  const count = headerRows || countHeaderRows(full);
  return [count < full.length ? tableBlock(full.slice(0, count), full.slice(count)) : tableBlock([], full)];
}

/**
 * Write out merged cells, by repeating their text in every place they cover.
 * @param {{ text: string, colSpan?: number, sameAsAbove?: boolean, sameAsLeft?: boolean }[]} cells
 * @param {string[]} [above] The row before, already written out.
 * @returns {string[]}
 */
export function expandRow(cells, above = []) {
  const row = [];
  for (const { text, colSpan = 1, sameAsAbove, sameAsLeft } of cells) {
    const value = sameAsAbove ? (above[row.length] ?? "") : sameAsLeft ? (row.at(-1) ?? "") : text;
    for (let i = 0; i < Math.min(Math.max(colSpan, 1), 100); i++) row.push(value);
  }
  return row;
}
