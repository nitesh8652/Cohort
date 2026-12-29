import { AppError } from "../../utils/AppError.js";
import { BlockCollector, readEntries, walkXml } from "./ooxml.service.js";
import { toSections } from "./text.service.js";

const BODY = "word/document.xml";
const STYLES = "word/styles.xml";

/** Ids of the heading styles. Their names are in English whatever the language of Word. */
function headingStyles(xml) {
  const ids = new Set();
  let id = null;
  walkXml(xml, {
    open: (name, attributes) => {
      if (name === "w:style") id = attributes["w:styleId"];
      else if (name === "w:name" && /^(heading \d|title)$/i.test(attributes["w:val"])) ids.add(id);
    },
  });
  return ids;
}

/**
 * Read a Word document. It doesn't store pages, only marks where Word last
 * started a new one, so those are used when present. Otherwise the text is
 * divided into sections, rather than guessing page numbers.
 * @param {Buffer} content
 * @returns {import("../../types/document.js").Page[]}
 */
export function readDocx(content) {
  const entries = readEntries(content, /^word\/(document|styles)\.xml$/);
  if (!entries[BODY]) throw new AppError(422, "This is not a valid Word document.");
  const headings = headingStyles(entries[STYLES] ?? "<none/>");

  const pages = [[]];
  let hasPageMarks = false;
  let textSinceBreak = false;
  let afterManualBreak = false;
  const collector = new BlockCollector((block) => pages.at(-1).push(block));

  const newPage = () => {
    collector.split();
    pages.push([]);
    textSinceBreak = false;
  };

  let inText = false;
  let moved = 0; // the old copy of text moved with tracked changes
  walkXml(entries[BODY], {
    open: (name, attributes) => {
      switch (name) {
        case "w:p": return collector.openParagraph();
        case "w:tbl": return collector.openTable();
        case "w:tr": return collector.openRow();
        case "w:tblHeader": if (!/^(0|false|off)$/.test(attributes["w:val"])) collector.markHeaderRow(); return;
        case "w:gridSpan": return collector.mergeCell({ colSpan: Number(attributes["w:val"]) || 1 });
        case "w:vMerge": if (attributes["w:val"] !== "restart") collector.mergeCell({ sameAsAbove: true }); return;
        case "w:tc": return collector.openCell();
        case "w:t": inText = true; return;
        case "w:tab": case "w:cr": return collector.addText(" ");
        case "w:pStyle": if (headings.has(attributes["w:val"])) collector.markHeading(); return;
        case "w:moveFrom": moved++; return;
        case "w:br":
          if (attributes["w:type"] !== "page") return collector.addText("\n");
          newPage();
          afterManualBreak = true;
          return;
        case "w:lastRenderedPageBreak":
          hasPageMarks = true;
          // Word also marks the page that a manual break started.
          if (!afterManualBreak || textSinceBreak) newPage();
          afterManualBreak = false;
      }
    },
    text: (text) => {
      if (!inText || moved) return;
      collector.addText(text);
      if (text.trim()) textSinceBreak = true;
    },
    close: (name) => {
      if (name === "w:p") collector.closeParagraph();
      else if (name === "w:tr") collector.closeRow();
      else if (name === "w:tbl") collector.closeTable();
      else if (name === "w:t") inText = false;
      else if (name === "w:moveFrom") moved--;
    },
  });

  if (!hasPageMarks) return toSections(pages.flat());
  return pages.map((blocks, i) => ({ pageNumber: i + 1, blocks, unit: "page" }));
}
