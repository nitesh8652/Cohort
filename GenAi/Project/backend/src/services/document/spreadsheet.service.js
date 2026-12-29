import path from "node:path/posix";
import { AppError } from "../../utils/AppError.js";
import { damaged, readEntries, walkXml } from "./ooxml.service.js";
import { clean, isAmount } from "./table.service.js";
import { decodeText, MAX_CHARACTERS, tooMuchText, toSections } from "./text.service.js";

/**
 * Spreadsheets. Each row becomes one line that repeats the column names,
 * "Sales, row 12 — Region: North; Revenue: 120", because a chunk may hold any
 * part of a table and has to make sense without its first row.
 *
 * @typedef {{ number: number, cells: Map<number, string> }} Row `cells` holds the filled cells by column, counted from 0.
 * @typedef {{ name: string | null, rows: Row[] }} Table
 * @typedef {import("../../types/document.js").Page} Page
 */

/** Longest column name to repeat in every row. */
const MAX_LABEL_LENGTH = 60;

/** Columns in an Excel sheet. */
const MAX_COLUMNS = 16_384;

/** 0 → "A", 26 → "AA". */
function columnLetters(index) {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

/** "AA12" → 26. */
const columnIndex = (reference) =>
  [.../^[A-Z]*/i.exec(reference)[0].toUpperCase()].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** Column names are in the first row with several cells, unless it already holds amounts. Titles may come before it. */
function findHeader(rows) {
  const first = rows.find(({ cells }) => cells.size > 1);
  return first && ![...first.cells.values()].some(isAmount) ? first : null;
}

/**
 * @param {Table[]} tables
 * @returns {Page[]}
 */
function tablesToSections(tables) {
  const blocks = [];
  let characters = 0;
  for (const { name, rows } of tables) {
    const header = findHeader(rows);
    let labels = null;
    for (const row of rows) {
      if (row.cells.size === 0) continue;
      const values = [...row.cells].map(([column, value]) =>
        labels ? `${labels.get(column) ?? `Column ${columnLetters(column)}`}: ${value}` : value,
      );
      const place = name ? `${name}, row ${row.number}` : `Row ${row.number}`;
      const text = `${place} — ${values.join(labels ? "; " : " | ")}`;
      // Checked here too, as short cells can stand for one long shared text.
      characters += text.length;
      if (characters > MAX_CHARACTERS) throw tooMuchText();
      blocks.push({ text, heading: false, row: true });
      if (row === header) labels = new Map([...row.cells].map(([column, value]) => [column, value.slice(0, MAX_LABEL_LENGTH)]));
    }
  }
  return toSections(blocks);
}

/**
 * Decode a CSV file. Excel on Windows saves plain "CSV" in the Windows character set.
 * @param {Buffer} content
 * @returns {string | null} `null` when it isn't text.
 */
export function decodeCsv(content) {
  const text = decodeText(content);
  if (text !== null) return text;
  // Every byte is valid in that character set, so look for ones that text never has.
  const isBinary = content.some((byte) => byte < 32 && byte !== 9 && byte !== 10 && byte !== 13);
  return isBinary ? null : new TextDecoder("windows-1252").decode(content);
}

/** The separator is the one used most in the first line, outside quotes. */
function findSeparator(text) {
  const [line] = text.trimStart().replace(/"[^"]*"/g, "").split(/[\r\n]/, 1);
  const count = (separator) => line.split(separator).length;
  return [",", ";", "\t", "|"].reduce((best, separator) => (count(separator) > count(best) ? separator : best));
}

/** @param {Buffer} content @returns {Page[]} */
export function readCsv(content) {
  let text = decodeCsv(content) ?? "";
  // Some programs name the separator in a first line that Excel hides.
  const named = /^sep=(.)\r?\n/i.exec(text);
  if (named) text = text.slice(named[0].length);
  const separator = named?.[1] ?? findSeparator(text);

  const rows = [];
  let row = { number: 1, cells: new Map() };
  let column = 0;
  let start = 0; // of the cell's text that is not yet in `cell`
  let cell = "";
  let quoted = false;

  const endCell = (end) => {
    const value = clean(cell + text.slice(start, end));
    if (value) row.cells.set(column, value);
    column++;
    cell = "";
    start = end + 1;
  };
  const endRow = (end) => {
    endCell(end);
    rows.push(row);
    row = { number: row.number + 1, cells: new Map() };
    column = 0;
  };

  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (quoted) {
      if (character !== '"') continue;
      cell += text.slice(start, i);
      if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = false;
      }
      start = i + 1;
    } else if (character === '"' && !(cell + text.slice(start, i)).trim()) {
      quoted = true; // a quote inside a cell is just a quote, as in 5" pipe
      start = i + 1;
    } else if (character === separator) {
      endCell(i);
    } else if (character === "\n" || character === "\r") {
      endRow(i);
      if (character === "\r" && text[i + 1] === "\n") {
        i++;
        start++;
      }
    }
  }
  endRow(text.length);
  return tablesToSections([{ name: null, rows }]);
}

const WORKBOOK = "xl/workbook.xml";
const RELATIONS = "xl/_rels/workbook.xml.rels";

/** Element names without a namespace prefix, which some programs add. */
const walk = (xml, { open, close, text }) => {
  const local = (name) => name.slice(name.indexOf(":") + 1);
  walkXml(xml, {
    open: open && ((name, attributes) => open(local(name), attributes)),
    close: close && ((name) => close(local(name))),
    text,
  });
};

/** Sheets in the order they are shown, and whether dates count from 1904, as in old Mac files. */
function readWorkbook(entries) {
  const targets = new Map();
  walk(entries[RELATIONS], {
    open: (name, { Id, Target }) => {
      if (name === "Relationship" && Target) targets.set(Id, path.resolve("/xl", Target).slice(1));
    },
  });
  const sheets = new Map(); // by entry name, so that none is read twice
  let from1904 = false;
  walk(entries[WORKBOOK], {
    open: (name, attributes) => {
      if (name === "workbookPr") from1904 = /^(1|true)$/.test(attributes.date1904);
      if (name !== "sheet") return;
      const id = Object.keys(attributes).find((key) => key.endsWith(":id"));
      const entry = targets.get(attributes[id]);
      if (entries[entry] && !sheets.has(entry)) sheets.set(entry, clean(attributes.name ?? ""));
    },
  });
  return { sheets, from1904 };
}

/** Texts that cells refer to by number. */
function readSharedStrings(xml) {
  const strings = [];
  let current = "";
  let inText = false;
  let phonetic = false; // reading aids for Japanese, not part of the text
  walk(xml, {
    open: (name) => {
      if (name === "si") current = "";
      else if (name === "rPh") phonetic = true;
      else if (name === "t") inText = !phonetic;
    },
    text: (text) => {
      if (inText) current += text;
    },
    close: (name) => {
      if (name === "si") strings.push(clean(current));
      else if (name === "rPh") phonetic = false;
      else if (name === "t") inText = false;
    },
  });
  return strings;
}

/** @typedef {"number" | "percent" | "date" | "duration"} Format */

/** What Excel's number format makes of a number. @returns {Format} */
function formatOf(id, code) {
  if (code === undefined) {
    if (id === 9 || id === 10) return "percent";
    if (id === 46) return "duration";
    // Built-in dates and times; 27 to 36 and 50 to 58 are those of East Asian versions.
    return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || id === 45 || id === 47 || (id >= 50 && id <= 58) ? "date" : "number";
  }
  const [positive] = code.replace(/"[^"]*"|\\.|_.|\*./g, "").split(";");
  if (/\[(h+|m+|s+)\]/i.test(positive)) return "duration";
  const plain = positive.replace(/\[[^\]]*\]/g, "").replace(/General/gi, "");
  if (/[dmyhs]/i.test(plain)) return "date";
  return plain.includes("%") ? "percent" : "number";
}

/** Format of each cell style, by its number. @returns {Format[]} */
function readStyles(xml) {
  const codes = new Map();
  const ids = [];
  let inCellFormats = false;
  walk(xml, {
    open: (name, { numFmtId, formatCode }) => {
      if (name === "numFmt") codes.set(Number(numFmtId), formatCode);
      else if (name === "cellXfs") inCellFormats = true;
      else if (name === "xf" && inCellFormats) ids.push(Number(numFmtId ?? 0));
    },
    close: (name) => {
      if (name === "cellXfs") inCellFormats = false;
    },
  });
  return ids.map((id) => formatOf(id, codes.get(id)));
}

const DAY_SECONDS = 86_400;

/** Write a stored number as the user sees it: 45292 may be 2024-01-01, and 0.15 may be 15%. */
function formatNumber(raw, format, from1904) {
  const value = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(value)) return raw;
  const tidy = (number) => String(Number(number.toPrecision(15))); // 0.1 + 0.2 is stored as 0.30000000000000004
  if (format === "percent") return `${tidy(value * 100)}%`;
  if (format === "number" || value < 0) return tidy(value);

  const seconds = Math.round(value * DAY_SECONDS);
  if (format === "duration") {
    const two = (number) => String(number).padStart(2, "0");
    return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
  }
  // Excel counts a 29 February 1900 that never was, so earlier dates are one day off.
  const epoch = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, value < 60 ? 31 : 30);
  const date = new Date(epoch + seconds * 1000);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() > 9999) return tidy(value);
  const [day, time] = date.toISOString().slice(0, 19).split("T");
  if (value < 1) return time;
  return seconds % DAY_SECONDS === 0 ? day : `${day} ${time}`;
}

/** @returns {Row[]} */
function readSheet(xml, { strings, formats, from1904 }) {
  const rows = [];
  let row = null;
  let column = -1;
  let cell = null;
  let raw = "";
  let inValue = false;
  let phonetic = false;

  const valueOf = ({ t: type = "n", s: style }) => {
    switch (type) {
      case "s": return strings[Number(raw)] ?? "";
      case "b": return raw.trim() === "1" ? "TRUE" : "FALSE";
      case "n": return formatNumber(raw, formats[Number(style ?? 0)] ?? "number", from1904);
      default: return clean(raw); // text, an error such as #N/A, or an ISO date
    }
  };

  walk(xml, {
    open: (name, attributes) => {
      switch (name) {
        case "row":
          row = { number: Number(attributes.r) || (rows.at(-1)?.number ?? 0) + 1, cells: new Map() };
          column = -1;
          return;
        case "c":
          column = attributes.r ? columnIndex(attributes.r) : column + 1;
          cell = attributes;
          raw = "";
          return;
        case "rPh": phonetic = true; return;
        // A formula's own text is in <f>, and is left out: <v> has its result.
        case "v":
        case "t": inValue = cell !== null && !phonetic;
      }
    },
    text: (text) => {
      if (inValue) raw += text;
    },
    close: (name) => {
      if (name === "v" || name === "t") inValue = false;
      else if (name === "rPh") phonetic = false;
      else if (name === "c" && row && cell) {
        const value = raw && valueOf(cell);
        if (value && column >= 0 && column < MAX_COLUMNS) row.cells.set(column, value);
        cell = null;
      } else if (name === "row" && row) {
        rows.push(row);
        row = null;
      }
    },
  });
  return rows;
}

/**
 * Read an Excel file, sheet by sheet. Formulas give the result Excel last saved.
 * @param {Buffer} content
 * @returns {Page[]}
 */
export function readXlsx(content) {
  const entries = readEntries(content, /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/);
  if (!entries[WORKBOOK] || !entries[RELATIONS]) throw new AppError(422, "This is not a valid Excel file.");
  const { sheets, from1904 } = readWorkbook(entries);
  if (sheets.size === 0) throw damaged();
  const context = {
    strings: entries["xl/sharedStrings.xml"] ? readSharedStrings(entries["xl/sharedStrings.xml"]) : [],
    formats: entries["xl/styles.xml"] ? readStyles(entries["xl/styles.xml"]) : [],
    from1904,
  };
  return tablesToSections([...sheets].map(([entry, name]) => ({ name, rows: readSheet(entries[entry], context) })));
}
