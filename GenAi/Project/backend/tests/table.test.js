import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { strToU8, zipSync } from "fflate";
import { chunkPage, countTokens, MAX_TOKENS } from "../src/services/document/chunk.service.js";
import { readDocx } from "../src/services/document/docx.service.js";
import { markdownToBlocks } from "../src/services/document/ocr.service.js";
import { findTables } from "../src/services/document/pdfTable.service.js";
import { labelledRow, toTable } from "../src/services/document/table.service.js";
import { toSections } from "../src/services/document/text.service.js";

/** Text items as PDF.js gives them: `[x, y, text]`, 10 high and 5 wide for each character. */
const items = (...pieces) => pieces.map(([x, y, str]) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10, hasEOL: true }));
const pdfText = (...pieces) => findTables(items(...pieces)).flatMap(({ blocks }) => blocks.map(({ text }) => text));

describe("tables in PDFs", () => {
  it("keep a value in its own column when the cell before it is blank", () => {
    assert.deepEqual(
      pdfText([50, 700, "Item"], [200, 700, "2024"], [300, 700, "2025"], [50, 685, "Revenue"], [200, 685, "100"], [300, 685, "120"], [50, 670, "Profit"], [300, 670, "22"]),
      ["Item | 2024 | 2025\nRevenue | 100 | 120\nProfit | (blank) | 22"],
    );
  });

  it("find right-aligned values under left-aligned names", () => {
    assert.deepEqual(
      pdfText([50, 700, "Item"], [200, 700, "A"], [300, 700, "B"], [50, 685, "X"], [225, 685, "7"], [325, 685, "8"], [50, 670, "Y"], [325, 670, "9"]),
      ["Item | A | B\nX | 7 | 8\nY | (blank) | 9"],
    );
  });

  it("find values far to the right of their names, without moving them to the next column", () => {
    // The 2025 column is blank, and the 2024 values end right before it.
    assert.deepEqual(
      pdfText([50, 700, "Item"], [200, 700, "2024"], [400, 700, "2025"], [50, 685, "X"], [380, 685, "7"], [50, 670, "Y"], [380, 670, "9"]),
      ["Item | 2024 | 2025\nX | 7 | (blank)\nY | 9 | (blank)"],
    );
    assert.deepEqual(
      pdfText([50, 700, "Region"], [150, 700, "2024"], [350, 700, "2025"], [150, 685, "Q1"], [250, 685, "Q2"], [350, 685, "Q1"], [450, 685, "Q2"], [50, 670, "North"], [225, 670, "1"], [425, 670, "3"], [525, 670, "4"]),
      ["Region | 2024 | 2024 | 2025 | 2025\n| Q1 | Q2 | Q1 | Q2\nNorth | 1 | (blank) | 3 | 4"],
    );
  });

  it("put wrapped lines in one cell, and names above two columns in both", () => {
    assert.deepEqual(
      pdfText([225, 715, "2024"], [50, 700, "Region"], [200, 700, "Q1"], [270, 700, "Q2"], [50, 670, "North"], [200, 670, "1"], [270, 670, "2"], [50, 640, "South and"], [270, 640, "3"], [270, 628, "est."], [50, 598, "West"], [200, 598, "4"]),
      ["| 2024 | 2024\nRegion | Q1 | Q2\nNorth | 1 | 2\nSouth and | (blank) | 3 est.\nWest | 4 | (blank)"],
    );
  });

  it("are read from columns made with spaces", () => {
    assert.deepEqual(pdfText([50, 700, "Item    2024    2025"], [50, 685, "Cost              22"]), ["Item | 2024 | 2025\nCost | (blank) | 22"]);
  });

  it("are not seen in lists or in text with two columns", () => {
    const line = "This is a line of ordinary text in a column";
    assert.deepEqual(pdfText(...[700, 688, 676].flatMap((y) => [[50, y, line], [320, y, line]])), []);
    assert.deepEqual(pdfText([50, 700, "1."], [80, 700, "First"], [50, 688, "2."], [80, 688, "Second"]), []);
  });
});

const cell = (text, properties = "") => `<w:tc><w:tcPr>${properties}</w:tcPr><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
const row = (...cells) => `<w:tr>${cells.join("")}</w:tr>`;
const docx = (body) => readDocx(Buffer.from(zipSync({ "word/document.xml": strToU8(`<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`) })));

describe("long tables", () => {
  const rows = Array.from({ length: 120 }, (_, i) => row(cell(`Customer ${i}`), cell(`City of customer ${i}`), cell(String(i * 7))));
  const table = `<w:tbl>${row(cell("Name"), cell("City"), cell("Balance"))}${rows.join("")}</w:tbl>`;

  it("have the column names in every chunk, and no cut or repeated row", () => {
    const chunks = docx(table).flatMap(({ blocks }) => chunkPage(blocks));
    assert.ok(chunks.length > 2);
    const seen = [];
    for (const chunk of chunks) {
      assert.ok(countTokens(chunk) <= MAX_TOKENS);
      const [names, ...lines] = chunk.split("\n");
      assert.equal(names, "Name | City | Balance");
      seen.push(...lines);
    }
    assert.deepEqual(seen, rows.map((_, i) => `Customer ${i} | City of customer ${i} | ${i * 7}`));
  });

  it("keep the column names on the next page and in the next section", () => {
    const pageBreak = "<w:r><w:lastRenderedPageBreak/></w:r>";
    const [first, second] = docx(
      `<w:tbl>${row(cell("Name"), cell("City"))}${row(cell("Ana"), cell("Pune"))}${row(`<w:tc><w:p>${pageBreak}<w:r><w:t>Ben</w:t></w:r></w:p></w:tc>`, cell("Goa"))}</w:tbl>`,
    );
    assert.equal(first.blocks[0].text, "Name | City\nAna | Pune");
    assert.equal(second.blocks[0].text, "Name | City\nBen | Goa");
    const sections = toSections(toTable([["Name", "Note"], ...Array.from({ length: 200 }, (_, i) => [`N${i}`, "x".repeat(40)])]));
    assert.ok(sections.length > 1 && sections.every(({ blocks }) => blocks[0].text.startsWith("Name | Note\n")));
  });

  it("write the column names into rows that are too long for a chunk, or when there are very many", () => {
    const long = chunkPage(toTable([["Name", "Story"], ["Ana", "One more sentence of a long story. ".repeat(150)], ["Ben", "Short"]]));
    assert.ok(long.length > 2 && long.every((chunk) => countTokens(chunk) <= MAX_TOKENS));
    assert.match(long[0], /Name: Ana; Story: One more/);
    assert.match(long.at(-1), /^Name \| Story\nBen \| Short$/);

    const names = Array.from({ length: 80 }, (_, i) => `Column name ${i}`);
    const wide = chunkPage(toTable([names, names.map((_, i) => `v${i}`), names.map((_, i) => `w${i}`)]));
    assert.ok(wide.every((chunk) => countTokens(chunk) <= MAX_TOKENS));
    assert.ok(wide.some((chunk) => chunk.includes("Column name 70: w70")));
  });

  it("don't leak part of a row into the text after them", () => {
    const text = { text: "A sentence after the table. ".repeat(60).trim(), heading: false };
    const chunks = chunkPage([...toTable([["Name", "Age"], ...Array.from({ length: 30 }, (_, i) => [`Person ${i}`, String(i)])]), text]);
    for (const chunk of chunks.slice(1)) assert.ok(!chunk.includes("Person") || chunk.startsWith("Name | Age"));
  });
});

describe("merged cells", () => {
  it("count for every row and column they cover", () => {
    const [{ blocks }] = docx(
      `<w:tbl>${row(cell("Region"), cell("2024", '<w:gridSpan w:val="2"/>'))}${row(cell("", "<w:vMerge/>"), cell("Q1"), cell("Q2"))}` +
        `${row(cell("North", '<w:vMerge w:val="restart"/>'), cell("1"), cell(""))}${row(cell("", "<w:vMerge/>"), cell("3"), cell("4"))}</w:tbl>`,
    );
    assert.equal(blocks[0].text, "Region | 2024 | 2024\nRegion | Q1 | Q2\nNorth | 1 | (blank)\nNorth | 3 | 4");
    assert.equal(labelledRow(blocks[0].table, blocks[0].table.rows[0]), "Region: North; 2024 Q1: 1; 2024 Q2: (blank)");
    const [scan] = markdownToBlocks(
      '<table><thead><tr><th rowspan="2">Region</th><th colspan="2">2024</th></tr><tr><th>Q1</th><th>Q2</th></tr></thead><tr><td>A &amp; B</td><td></td><td>4</td></tr></table>',
    );
    assert.equal(scan.text, "Region | 2024 | 2024\nRegion | Q1 | Q2\nA & B | (blank) | 4");
  });
});
