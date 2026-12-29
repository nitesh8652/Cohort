import { isAmount, toTable } from "./table.service.js";

/**
 * Finds tables on a PDF page. A PDF stores only pieces of text with their
 * position, so rows and columns are worked out from where the pieces are. That
 * way a blank cell is seen as blank, and the value after it stays in its own column.
 *
 * Distances are in multiples of the text height.
 *
 * @typedef {{ text: string, x0: number, x1: number, y: number, height: number }} Cell
 * @typedef {{ cells: Cell[], y: number, height: number }} Row
 */

/** A gap this wide separates two cells; spaces between words are about 0.3, and up to 0.8 in justified text. */
const CELL_GAP = 1;

/** Rows further apart than this are not in the same table. */
const ROW_GAP = 3.5;

/** Lines at most this far apart may be one cell with wrapped text. */
const LINE_GAP = 1.35;

/** Longer cells on average, in characters, are columns of ordinary text and not a table. */
const MAX_AVERAGE_LENGTH = 28;

/** Rows with a single cell allowed in a row, such as "Assets" above a group. */
const MAX_SINGLES = 2;

/** A longer single cell is a paragraph after the table. */
const MAX_SINGLE_LENGTH = 60;

const BULLET = /^([•◦▪●○■\-–*]|\(?[\da-z]{1,3}[.)])$/i;

/** Text pieces with their position. Reports in fixed-width type use spaces for columns, so those are split too. */
function toPieces(items) {
  return items.flatMap(({ str, transform, width, height }, index) => {
    if (!str.trim() || !height || Math.abs(transform[1]) > 0.01 * Math.abs(transform[0])) return []; // blank or not horizontal
    const perCharacter = width / str.length;
    return Array.from(str.matchAll(/\S+(?:\s{1,2}\S+)*/g), (match) => ({
      index,
      text: match[0],
      x0: transform[4] + match.index * perCharacter,
      x1: transform[4] + (match.index + match[0].length) * perCharacter,
      y: transform[5],
      height,
    }));
  });
}

/** Group pieces on the same line into rows, from top to bottom, and close ones into cells. @returns {Row[]} */
function toRows(pieces) {
  const rows = [];
  for (const piece of pieces.toSorted((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && row.y - piece.y <= 0.35 * Math.min(row.height, piece.height)) row.pieces.push(piece);
    else rows.push({ y: piece.y, height: piece.height, pieces: [piece] });
  }
  return rows.map(({ y, height, pieces: parts }) => {
    const cells = [];
    for (const part of parts.sort((a, b) => a.x0 - b.x0)) {
      const cell = cells.at(-1);
      const gap = cell ? part.x0 - cell.x1 : Infinity;
      if (gap > CELL_GAP * height) cells.push({ ...part });
      else {
        cell.text += (gap > 0.15 * height ? " " : "") + part.text;
        cell.x1 = Math.max(cell.x1, part.x1);
      }
    }
    return { y, height: Math.max(...parts.map((part) => part.height)), cells, indexes: parts.map((part) => part.index) };
  });
}

/** Runs of rows that may be a table: several cells in at least two of them. */
function findRuns(rows) {
  const runs = [];
  for (let start = 0; start < rows.length; start++) {
    if (rows[start].cells.length < 2) continue;
    let end = start; // last row with several cells
    for (let i = start + 1; i < rows.length && i - end <= MAX_SINGLES + 1; i++) {
      if (rows[i - 1].y - rows[i].y > ROW_GAP * Math.max(rows[i].height, rows[i - 1].height)) break;
      if (rows[i].cells.length > 1) end = i;
      else if (rows[i].cells[0].text.length > MAX_SINGLE_LENGTH) break;
    }
    if (end > start) runs.push({ start, end });
    start = end;
  }
  return runs;
}

const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);

/** Horizontal range of each column. Rows with the most cells show them best, so they go first. */
function findColumns(rows) {
  const most = Math.max(...rows.map(({ cells }) => cells.length));
  const fullest = rows.findIndex(({ cells }) => cells.length === most);
  const columns = [];
  const order = rows.map((row, i) => ({ row, i })).sort((a, b) => b.row.cells.length - a.row.cells.length || a.i - b.i);
  for (const { row, i } of order) {
    for (const cell of row.cells) {
      const hits = columns.filter((column) => overlap(cell, column) > 0);
      if (hits.length === 1) {
        hits[0].x0 = Math.min(hits[0].x0, cell.x0);
        hits[0].x1 = Math.max(hits[0].x1, cell.x1);
      } else if (hits.length === 0) {
        // A name centred above two columns belongs to both, and is no column itself.
        const between = columns.some((column) => column.x1 <= cell.x0) && columns.some((column) => column.x0 >= cell.x1);
        if (!(i < fullest && between)) columns.push({ x0: cell.x0, x1: cell.x1 });
      }
    }
  }
  return columns.sort((a, b) => a.x0 - b.x0);
}

/** Put the cells of a row in their columns. One that covers several columns is repeated in each. */
function placeCells({ cells }, columns) {
  const placed = columns.map(() => "");
  for (const cell of cells) {
    let targets = columns.flatMap((column, i) => (overlap(cell, column) > 0 ? [i] : []));
    if (targets.length === 0) {
      const right = columns.findIndex((column) => column.x0 >= cell.x1);
      targets = right < 1 ? [right < 0 ? columns.length - 1 : 0] : [right - 1, right];
    }
    for (const i of targets) placed[i] = placed[i] ? `${placed[i]} ${cell.text}` : cell.text;
  }
  return placed;
}

/** The rows at the top that hold names: those before the first amount, or just the first row. */
function nameRows(rows) {
  const firstAmount = rows.findIndex((row) => row.some(isAmount));
  return rows.slice(0, firstAmount < 0 ? 1 : Math.min(firstAmount, 3));
}

/**
 * Join a column without a name to the one it belongs to. Names are often on
 * the left of a column and amounts on the right, which looks like two columns.
 * The left neighbour goes first, as the other way round is rare. Columns that
 * both have a value in some row are really two.
 */
function joinSplitColumns(rows) {
  const names = nameRows(rows);
  const canJoin = (a, b) => rows.every((row) => !row[a] || !row[b]);
  for (let i = 1; i < rows[0].length; i++) {
    if (names.length === 0 || names.some((row) => row[i])) continue;
    const left = canJoin(i - 1, i) ? i - 1 : i + 1 < rows[0].length && canJoin(i, i + 1) ? i : -1;
    if (left < 0) continue;
    for (const row of rows) row.splice(left, 2, row[left] || row[left + 1]);
    i--;
  }
}

/**
 * Repeat a name over the columns it stands above, where it was written at the
 * left: "2024, blank, 2025, blank" over "Q1, Q2, Q1, Q2". Only when the names
 * below repeat, as a column such as "Total" may stand alone otherwise.
 */
function fillGroupNames(rows) {
  const names = nameRows(rows);
  names.slice(0, -1).forEach((row, i) => {
    const below = names[i + 1].filter(Boolean);
    if (new Set(below).size === below.length) return;
    for (let column = 2; column < row.length; column++) {
      if (!row[column] && names[i + 1][column]) row[column] = row[column - 1];
    }
  });
}

const median = (numbers) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;

/** Join the lines of cells with wrapped text, where they are closer together than rows are. */
function joinWrappedLines(texts, rows) {
  const gaps = rows.slice(1).map((row, i) => (rows[i].y - row.y) / Math.max(row.height, rows[i].height));
  const usual = median(gaps.filter((_, i) => texts[i + 1][0]));
  const joined = [texts[0]];
  texts.slice(1).forEach((row, i) => {
    const isClose = gaps[i] <= LINE_GAP;
    const isUnderNames = joined.length === 1 && joined[0][0] && !joined[0].some(isAmount) && !row.some(isAmount);
    if (!row[0] && isClose && (usual > gaps[i] * 1.1 || isUnderNames)) {
      const last = joined.at(-1);
      row.forEach((text, column) => {
        if (text) last[column] = last[column] ? `${last[column]} ${text}` : text;
      });
    } else joined.push(row);
  });
  return joined;
}

function isTable(rows, texts) {
  const lengths = rows.flatMap(({ cells }) => cells.map(({ text }) => text.length));
  if (lengths.reduce((sum, length) => sum + length, 0) / lengths.length > MAX_AVERAGE_LENGTH) return false;
  const usedColumns = texts[0].map((_, i) => texts.filter((row) => row[i]));
  if (usedColumns.filter((used) => used.length > 1).length < 2) return false;
  const isList = texts[0].length === 2 && usedColumns[0].every(([first]) => BULLET.test(first));
  return !isList;
}

/**
 * Find the tables among a page's text items.
 * @param {{ str: string, transform: number[], width: number, height: number }[]} items As PDF.js gives them.
 * @returns {{ blocks: import("../../types/document.js").Block[], indexes: Set<number> }[]} Each table with the items it is made of.
 */
export function findTables(items) {
  const rows = toRows(toPieces(items));
  return findRuns(rows).flatMap(({ start, end }) => {
    let run = rows.slice(start, end + 1);
    const columns = findColumns(run);
    if (columns.length < 2) return [];
    // Names above several columns may stand alone in their row.
    for (let i = start - 1; i >= 0 && start - i <= 2; i--) {
      const [cell, ...others] = rows[i].cells;
      const isAbove = others.length === 0 && cell.x0 >= columns[1].x0 - rows[i].height && cell.x1 <= columns.at(-1).x1 + rows[i].height;
      if (!isAbove || cell.text.length > MAX_AVERAGE_LENGTH || rows[i].y - rows[i + 1].y > ROW_GAP * rows[i].height) break;
      run = [rows[i], ...run];
    }
    // The last row may go on in its later columns.
    for (let i = end + 1; i < rows.length; i++) {
      const isRest = rows[i].cells.every(({ x0 }) => x0 >= columns[1].x0 - rows[i].height);
      if (!isRest || rows[i - 1].y - rows[i].y > LINE_GAP * rows[i].height) break;
      run = [...run, rows[i]];
    }
    const texts = run.map((row) => placeCells(row, columns));
    if (!isTable(run, texts)) return [];
    joinSplitColumns(texts);
    fillGroupNames(texts);

    const indexes = new Set(run.flatMap((row) => row.indexes));
    // The blanks between cells are part of the table too.
    items.forEach(({ str, transform }, index) => {
      if (!str.trim() && transform[5] <= run[0].y + 1 && transform[5] >= run.at(-1).y - 1) indexes.add(index);
    });
    return [{ blocks: toTable(joinWrappedLines(texts, run)), indexes }];
  });
}
