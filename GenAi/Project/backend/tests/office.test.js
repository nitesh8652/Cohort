import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { strToU8, zipSync } from "fflate";
import { readDocx } from "../src/services/document/docx.service.js";
import { readPptx } from "../src/services/document/pptx.service.js";
import { readText } from "../src/services/document/text.service.js";

const zip = (files) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
const docx = (body, styles) =>
  zip({ "word/document.xml": `<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`, ...(styles && { "word/styles.xml": styles }) });
const run = (text) => `<w:r><w:t>${text}</w:t></w:r>`;
const p = (...runs) => `<w:p>${runs.join("")}</w:p>`;
const MARK = "<w:r><w:lastRenderedPageBreak/></w:r>";
const BREAK = '<w:r><w:br w:type="page"/></w:r>';
const texts = (pages) => pages.map(({ blocks }) => blocks.map(({ text }) => text));

describe("Word documents", () => {
  it("use Word's page marks, also in the middle of a paragraph", () => {
    const pages = readDocx(docx(p(run("One &amp; only")) + p(run("starts here "), MARK, run("ends here")) + p(MARK, run("Three"))));
    assert.deepEqual(texts(pages), [["One & only", "starts here"], ["ends here"], ["Three"]]);
    assert.ok(pages.every(({ unit }) => unit === "page"));
  });

  it("count a manual page break and Word's mark for it once", () => {
    const pages = readDocx(docx(p(run("One"), BREAK) + p(MARK, run("Two"), MARK, run("Three")) + p(BREAK, BREAK) + p(MARK, run("Five"))));
    assert.deepEqual(texts(pages), [["One"], ["Two"], ["Three"], [], ["Five"]]);
  });

  it("have sections, not pages, when Word saved no marks", () => {
    const pages = readDocx(docx(p(run("One"), BREAK) + p(run("Two"))));
    assert.deepEqual(pages.map(({ unit }) => unit), ["section"]);
  });

  it("keep headings and table rows, and leave out deleted and duplicate text", () => {
    const styles = '<w:styles xmlns:w="w"><w:style w:styleId="Titre1"><w:name w:val="heading 1"/></w:style></w:styles>';
    const cell = (text) => `<w:tc>${p(run(text))}</w:tc>`;
    const [{ blocks }] = readDocx(
      docx(
        `<w:p><w:pPr><w:pStyle w:val="Titre1"/></w:pPr>${run("Sales")}</w:p>` +
          `<w:tbl><w:tr>${cell("Revenue")}${cell("")}${cell("140")}</w:tr></w:tbl>` +
          `<w:p>${run("Kept")}<w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>` +
          `<w:p><mc:AlternateContent xmlns:mc="m"><mc:Choice>${run("Once")}</mc:Choice><mc:Fallback>${run("Once")}</mc:Fallback></mc:AlternateContent></w:p>`,
        styles,
      ),
    );
    assert.deepEqual(blocks, [
      { text: "Sales", heading: true },
      { text: "Revenue | | 140", heading: false, table: { header: [], rows: [["Revenue", "", "140"]] } },
      { text: "Kept", heading: false },
      { text: "Once", heading: false },
    ]);
  });

  it("fail clearly when damaged", () => {
    assert.throws(() => readDocx(Buffer.from("PK\x03\x04 nonsense")), /damaged/);
    assert.throws(() => readDocx(docx("<w:p>")), /damaged/);
    assert.throws(() => readDocx(zip({ "other.xml": "<a/>" })), /not a valid Word/);
  });
});

describe("PowerPoint files", () => {
  it("number slides as shown, whatever their file names", () => {
    const shape = (type, text) =>
      `<p:sp><p:nvSpPr><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
    const slide = (title, body) => `<p:sld xmlns:p="p" xmlns:a="a">${shape("title", title)}${shape("body", body)}</p:sld>`;
    const pages = [
      ...readPptx(
        zip({
          "ppt/presentation.xml": '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="1" r:id="r2"/><p:sldId id="2" r:id="r1"/></p:sldIdLst></p:presentation>',
          "ppt/_rels/presentation.xml.rels": '<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="/ppt/slides/slide2.xml"/></Relationships>',
          "ppt/slides/slide1.xml": slide("Last", "Bye"),
          "ppt/slides/slide2.xml": slide("First", "Hello"),
        }),
      ),
    ];
    assert.deepEqual(texts(pages), [["First", "Hello"], ["Last", "Bye"]]);
    assert.deepEqual(pages.map(({ pageNumber, unit }) => [pageNumber, unit]), [[1, "slide"], [2, "slide"]]);
    assert.equal(pages[0].blocks[0].heading, true);
  });
});

describe("zip bombs", () => {
  const bomb = docx(p(run(" ".repeat(50 * 1024 * 1024))));

  it("are refused by their stated size", () => {
    assert.ok(bomb.length < 2 * 1024 * 1024);
    assert.throws(() => readDocx(bomb), /too much text/);
  });

  it("never unpack past the size they state", () => {
    const lying = Buffer.from(bomb);
    const directory = lying.lastIndexOf(Buffer.from("PK\x01\x02", "latin1"));
    lying.writeUInt32LE(1000, directory + 24);
    const before = process.memoryUsage().arrayBuffers;
    assert.throws(() => readDocx(lying), /damaged/);
    assert.ok(process.memoryUsage().arrayBuffers - before < 10 * 1024 * 1024);
  });
});

it("long text is divided into sections without losing any", () => {
  const words = Array.from({ length: 3000 }, (_, i) => `word${i}`);
  const pages = readText(Buffer.from(words.join(" ")));
  assert.ok(pages.length > 5 && pages.every(({ blocks }) => blocks[0].text.length <= 4000));
  assert.equal(texts(pages).flat().join(" "), words.join(" "));
  assert.deepEqual(texts(readText(Buffer.from("\ufeffHi\r\n\r\nthere", "utf16le"))), [["Hi", "there"]]);
});
