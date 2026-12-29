import { strFromU8, unzipSync } from "fflate";
import { SaxesParser } from "saxes";
import { AppError } from "../../utils/AppError.js";
import { expandRow, toTable } from "./table.service.js";
import { tooMuchText } from "./text.service.js";

/** Most XML read from one Office file. A small zip can otherwise expand to gigabytes. */
const MAX_XML_BYTES = 20 * 1024 * 1024;

/**
 * Read chosen entries of an Office file, which is a zip of XML files.
 * @param {Buffer} content
 * @param {RegExp} wanted Matches the names of the entries to read.
 * @returns {Record<string, string>} XML by entry name.
 */
export function readEntries(content, wanted) {
  let total = 0;
  let entries;
  try {
    entries = unzipSync(content, {
      filter: ({ name, originalSize }) => {
        if (!wanted.test(name)) return false;
        // An entry is never unpacked past the size it states, so this check can't be cheated.
        total += originalSize;
        if (total > MAX_XML_BYTES) throw tooMuchText();
        return true;
      },
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw damaged();
  }
  return Object.fromEntries(Object.entries(entries).map(([name, bytes]) => [name, strFromU8(bytes)]));
}

export const damaged = () => new AppError(422, "This file is damaged and could not be read.");

/**
 * Go through XML in order without building a tree, which would take many times its size.
 * @param {string} xml
 * @param {{ open?: (name: string, attributes: Record<string, string>) => void, close?: (name: string) => void, text?: (text: string) => void }} handlers
 */
export function walkXml(xml, { open, close, text }) {
  const parser = new SaxesParser();
  parser.on("error", () => {
    throw damaged();
  });
  // Older apps get a second copy of some content in mc:Fallback. Reading both would double it.
  let fallbacks = 0;
  parser.on("opentag", ({ name, attributes }) => {
    if (name === "mc:Fallback") fallbacks++;
    if (!fallbacks) open?.(name, attributes);
  });
  parser.on("closetag", ({ name }) => {
    if (!fallbacks) close?.(name);
    if (name === "mc:Fallback") fallbacks--;
  });
  if (text) parser.on("text", (value) => !fallbacks && text(value));
  parser.write(xml).close();
}

/**
 * Collects paragraphs and tables into blocks.
 */
export class BlockCollector {
  /** @param {(block: import("../../types/document.js").Block) => void} emit */
  constructor(emit) {
    this.emit = emit;
    this.paragraphs = []; // a text box puts paragraphs inside a paragraph
    this.tables = []; // a cell can hold another table
  }

  openParagraph() {
    this.paragraphs.push({ text: "", heading: false });
  }

  addText(text) {
    const paragraph = this.paragraphs.at(-1);
    if (paragraph) paragraph.text += text;
  }

  markHeading() {
    const paragraph = this.paragraphs.at(-1);
    if (paragraph) paragraph.heading = true;
  }

  closeParagraph() {
    const paragraph = this.paragraphs.pop();
    if (paragraph) this.#add(paragraph);
  }

  /** End the open text here, and carry on with the rest in new blocks. Call at the end of a page. */
  split() {
    if (this.tables.length > 0) {
      // An open row stays whole, on the next page.
      const [table] = this.tables;
      if (table.rows.length === 0) return;
      const blocks = this.#toBlocks(table);
      blocks.forEach(this.emit);
      table.header = blocks[0]?.table?.header ?? table.header;
      table.above = table.rows.at(-1);
      table.rows = [];
      return;
    }
    for (const paragraph of this.paragraphs) {
      this.#add(paragraph);
      paragraph.text = "";
    }
  }

  openTable() {
    this.tables.push({ rows: [], cells: null, headerRows: 0, header: undefined, above: undefined });
  }

  openRow() {
    const table = this.tables.at(-1);
    if (table) table.cells = [];
  }

  /** Mark the open row as column names. */
  markHeaderRow() {
    const table = this.tables.at(-1);
    if (table?.rows.length === table?.headerRows) table.headerRows++;
  }

  /** @param {{ colSpan?: number, sameAsAbove?: boolean, sameAsLeft?: boolean }} [merge] How it is merged with other cells. */
  openCell(merge) {
    this.tables.at(-1)?.cells?.push({ text: "", ...merge });
  }

  /** Add how the open cell is merged, where that comes after its start. */
  mergeCell(merge) {
    Object.assign(this.tables.at(-1)?.cells?.at(-1) ?? {}, merge);
  }

  closeRow() {
    const table = this.tables.at(-1);
    if (!table?.cells) return;
    table.rows.push(expandRow(table.cells, table.rows.at(-1) ?? table.above));
    table.cells = null;
  }

  closeTable() {
    const table = this.tables.pop();
    if (!table) return;
    for (const block of this.#toBlocks(table)) this.#add(block);
  }

  #toBlocks({ rows, headerRows, header }) {
    return toTable(rows, { headerRows, header });
  }

  #add(block) {
    const cell = this.tables.at(-1)?.cells?.at(-1);
    const text = block.table ? block.text : block.text.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
    if (!text) return;
    if (cell) cell.text = [cell.text, text.replaceAll("\n", " ")].filter(Boolean).join(" ");
    else this.emit(block.table ? block : { text, heading: block.heading });
  }
}
