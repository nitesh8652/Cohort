import { createCanvas } from "@napi-rs/canvas";

const escape = (text) => text.replace(/[\\()]/g, "\\$&");

/** Break text into lines of about 90 characters. */
const wrap = (text) => text.match(/.{1,90}(?:\s|$)/g).map((line) => line.trim());

/**
 * Build a real PDF. Each page is a list of paragraphs: a string, or
 * `{ heading: "..." }` for larger text.
 * @param {(string | { heading: string })[][]} pages
 * @param {{ size?: number }} [options] Pad the file to exactly this many bytes.
 */
export function makePdf(pages, { size } = {}) {
  const build = (padding) => {
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    pages.forEach((paragraphs, i) => {
      let y = 2900;
      let content = "BT\n";
      for (const paragraph of paragraphs) {
        const fontSize = paragraph.heading ? 18 : 10;
        for (const line of wrap(paragraph.heading ?? paragraph)) {
          content += `/F1 ${fontSize} Tf 1 0 0 1 50 ${y} Tm (${escape(line)}) Tj\n`;
          y -= fontSize * 1.2;
        }
        y -= 12;
      }
      content += "ET";
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 3000] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      );
    });
    let file = `%PDF-1.4\n%${"x".repeat(padding)}\n`;
    const offsets = objects.map((object, i) => {
      const offset = file.length;
      file += `${i + 1} 0 obj\n${object}\nendobj\n`;
      return offset;
    });
    const xref = file.length;
    file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) file += `${String(offset).padStart(10, "0")} 00000 n \n`;
    return `${file}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  };
  let file = build(0);
  if (size) {
    file = build(size - file.length);
    file = build(size - file.length + size - build(0).length); // the xref offset may have grown a few digits
  }
  return Buffer.from(file, "latin1");
}

/** A small grey JPEG. */
export const makeJpeg = () => {
  const canvas = createCanvas(60, 80);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ccc";
  context.fillRect(0, 0, 60, 80);
  return canvas.toBuffer("image/jpeg");
};

/**
 * Build a PDF where each page is either "scan", a full-page image, or typed text.
 * @param {string[]} pages
 */
export function makeScan(pages) {
  const jpeg = makeJpeg().toString("latin1");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Type /XObject /Subtype /Image /Width 60 /Height 80 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream`,
  ];
  pages.forEach((page, i) => {
    const text = wrap(page || " ").map((line, n) => `1 0 0 1 50 ${750 - n * 12} Tm (${escape(line)}) Tj`).join("\n");
    const content = page === "scan" ? "q 612 0 0 792 0 0 cm /I Do Q" : `BT /F1 10 Tf\n${text}\nET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> /XObject << /I 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
  });
  const body = objects.map((object, i) => `${i + 1} 0 obj\n${object}\nendobj\n`).join("");
  return Buffer.from(`%PDF-1.4\n${body}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n%%EOF`, "latin1"); // PDF.js finds the objects itself
}
