import path from "node:path/posix";
import { AppError } from "../../utils/AppError.js";
import { BlockCollector, readEntries, walkXml } from "./ooxml.service.js";

const PRESENTATION = "ppt/presentation.xml";
const RELATIONS = "ppt/_rels/presentation.xml.rels";

/** Entry names of the slides in the order they are shown, which their file names don't follow. */
function slideNames(entries) {
  const targets = new Map();
  walkXml(entries[RELATIONS], {
    open: (name, { Id, Target }) => {
      // Targets are relative to "ppt/", or start with "/" for the whole file.
      if (name === "Relationship" && Target) targets.set(Id, path.resolve("/ppt", Target).slice(1));
    },
  });
  const names = [];
  walkXml(entries[PRESENTATION], {
    open: (name, attributes) => {
      if (name === "p:sldId") names.push(targets.get(attributes["r:id"]));
    },
  });
  return names;
}

const isOn = (value) => /^(1|true)$/.test(value);

/** Text of one slide. */
function readSlide(xml) {
  const blocks = [];
  const collector = new BlockCollector((block) => blocks.push(block));
  let isTitle = false;
  let inText = false;
  walkXml(xml, {
    open: (name, attributes) => {
      switch (name) {
        case "p:sp": isTitle = false; return;
        case "p:ph": isTitle = /^(title|ctrTitle)$/.test(attributes.type); return;
        case "a:p":
          collector.openParagraph();
          if (isTitle) collector.markHeading();
          return;
        case "a:tbl": return collector.openTable();
        case "a:tr": return collector.openRow();
        // The cells covered by a wide one are there too, marked as merged.
        case "a:tc": return collector.openCell({ sameAsAbove: isOn(attributes.vMerge), sameAsLeft: isOn(attributes.hMerge) });
        case "a:br": return collector.addText("\n");
        case "a:t": inText = true;
      }
    },
    text: (text) => inText && collector.addText(text),
    close: (name) => {
      if (name === "a:p") collector.closeParagraph();
      else if (name === "a:tr") collector.closeRow();
      else if (name === "a:tbl") collector.closeTable();
      else if (name === "a:t") inText = false;
      else if (name === "p:sp") isTitle = false;
    },
  });
  return blocks;
}

/**
 * Read a PowerPoint file, one slide at a time. Speaker notes are left out.
 * @param {Buffer} content
 * @returns {Generator<import("../../types/document.js").Page>}
 */
export function* readPptx(content) {
  const entries = readEntries(content, /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/[^/]+\.xml)$/);
  if (!entries[PRESENTATION] || !entries[RELATIONS]) throw new AppError(422, "This is not a valid PowerPoint file.");
  for (const [i, name] of slideNames(entries).entries()) {
    yield { pageNumber: i + 1, blocks: entries[name] ? readSlide(entries[name]) : [], unit: "slide" };
  }
}
