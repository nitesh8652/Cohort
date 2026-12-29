import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { strToU8, zipSync } from "fflate";
import { decodeCsv, readCsv, readXlsx } from "../src/services/document/spreadsheet.service.js";

const lines = (pages) => pages.flatMap(({ blocks }) => blocks.map(({ text }) => text));
const csv = (text, encoding) => lines(readCsv(Buffer.from(text, encoding)));

describe("CSV files", () => {
  it("repeat the column names in every row", () => {
    assert.deepEqual(csv("Region,2025,Note\r\nNorth,120,\r\n\r\nSouth,80,late,extra\r\n"), [
      "Row 1 — Region | 2025 | Note",
      "Row 2 — Region: North; 2025: 120",
      "Row 4 — Region: South; 2025: 80; Note: late; Column D: extra",
    ]);
    assert.ok(readCsv(Buffer.from("a,b\n1,2")).every(({ unit }) => unit === "section"));
  });

  it("don't take a row of amounts for column names, but skip a title above them", () => {
    assert.deepEqual(csv("Ana,23\nBen,31"), ["Row 1 — Ana | 23", "Row 2 — Ben | 31"]);
    assert.deepEqual(csv("Staff list\nName,Age\nAna,23"), ["Row 1 — Staff list", "Row 2 — Name | Age", "Row 3 — Name: Ana; Age: 23"]);
  });

  it("can have quoted separators, quotes and line breaks", () => {
    assert.deepEqual(csv('Name,Size\n"Doe, ""JD""\nJane",5" pipe\n'), ["Row 1 — Name | Size", 'Row 2 — Name: Doe, "JD" Jane; Size: 5" pipe']);
  });

  it("can use other separators and character sets", () => {
    const expected = ["Row 1 — Name | City", "Row 2 — Name: José; City: Köln"];
    for (const s of [";", "\t", "|"]) assert.deepEqual(csv(`Name${s}City\nJosé${s}Köln`), expected);
    assert.deepEqual(csv("sep=;\r\nName;City\r\nJosé;Köln"), expected);
    assert.deepEqual(csv("Name,City\nJosé,Köln", "latin1"), expected);
    assert.deepEqual(csv("\ufeffName,City\nJosé,Köln", "utf16le"), expected);
    assert.equal(decodeCsv(Buffer.from([0x50, 0x4b, 3, 4, 0xff])), null);
  });
});

const xlsx = ({ sheets, strings = "", styles = "", workbookPr = "" }) =>
  Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries({
          "xl/workbook.xml": `<workbook xmlns:r="r">${workbookPr}<sheets>${sheets.map(([name], i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="r${i}"/>`).join("")}</sheets></workbook>`,
          // File names in reverse, to show that they don't matter.
          "xl/_rels/workbook.xml.rels": `<Relationships>${sheets.map((_, i) => `<Relationship Id="r${i}" Target="worksheets/sheet${9 - i}.xml"/>`).join("")}</Relationships>`,
          "xl/sharedStrings.xml": `<sst>${strings}</sst>`,
          "xl/styles.xml": `<styleSheet>${styles}</styleSheet>`,
          ...Object.fromEntries(sheets.map(([, rows], i) => [`xl/worksheets/sheet${9 - i}.xml`, `<worksheet><sheetData>${rows}</sheetData></worksheet>`])),
        }).map(([name, text]) => [name, strToU8(text)]),
      ),
    ),
  );

describe("Excel files", () => {
  it("name the sheet and row, in the order of the workbook", () => {
    const file = xlsx({
      strings: "<si><t>Region</t></si><si><r><t>Reve</t></r><r><t>nue</t></r><rPh><t>x</t></rPh></si><si><t>North &amp; East</t></si>",
      sheets: [
        ["Sales", '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="5"><c r="A5" t="s"><v>2</v></c><c r="B5"/><c r="C5"><f>SUM(1,2)</f><v>0.30000000000000004</v></c></row>'],
        ["Notes", '<row><c t="inlineStr"><is><t>Hello</t></is></c><c t="b"><v>1</v></c><c t="e"><v>#N/A</v></c></row>'],
      ],
    });
    assert.deepEqual(lines(readXlsx(file)), [
      "Sales, row 1 — Region | Revenue",
      "Sales, row 5 — Region: North & East; Revenue: 0.3",
      "Notes, row 1 — Hello | TRUE | #N/A",
    ]);
  });

  it("show dates, times and percentages as the user sees them", () => {
    const styles =
      '<numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="[h]:mm"/><numFmt numFmtId="166" formatCode="[Red]&quot;days&quot; 0.0"/></numFmts>' +
      '<cellStyleXfs><xf numFmtId="14"/></cellStyleXfs>' +
      `<cellXfs>${[0, 164, 22, 20, 165, 10, 166].map((id) => `<xf numFmtId="${id}"/>`).join("")}</cellXfs>`;
    const cells = [[0, 45292], [1, 45292], [2, 45292.75], [3, 0.5], [4, 1.5], [5, 0.15], [6, 7]];
    const row = `<row>${cells.map(([s, v]) => `<c s="${s}"><v>${v}</v></c>`).join("")}</row>`;
    assert.deepEqual(lines(readXlsx(xlsx({ styles, sheets: [["S", row]] }))), [
      "S, row 1 — 45292 | 2024-01-01 | 2024-01-01 18:00:00 | 12:00:00 | 36:00:00 | 15% | 7",
    ]);
    const old = xlsx({ styles, workbookPr: '<workbookPr date1904="1"/>', sheets: [["S", '<row><c s="1"><v>43830</v></c></row>']] });
    assert.deepEqual(lines(readXlsx(old)), ["S, row 1 — 2024-01-01"]);
  });

  it("are refused when one long text is repeated without end", () => {
    const row = `<row>${'<c t="s"><v>0</v></c>'.repeat(10)}</row>`;
    const file = xlsx({ strings: `<si><t>${"x".repeat(30_000)}</t></si>`, sheets: [["S", row.repeat(5000)]] });
    assert.throws(() => readXlsx(file), /too much text/);
  });

  it("fail clearly when damaged", () => {
    assert.throws(() => readXlsx(Buffer.from("PK\x03\x04 nonsense")), /damaged/);
    assert.throws(() => readXlsx(Buffer.from(zipSync({ "a.xml": strToU8("<a/>") }))), /not a valid Excel/);
  });
});
