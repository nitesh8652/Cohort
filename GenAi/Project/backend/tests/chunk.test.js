import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chunkPage, countTokens, MAX_TOKENS } from "../src/services/document/chunk.service.js";

const sentence = (n) => `Sentence number ${n} explains one more detail of the loan agreement.`;
const paragraph = (from, count) => ({
  heading: false,
  text: Array.from({ length: count }, (_, i) => sentence(from + i)).join(" "),
});
const heading = (text) => ({ heading: true, text });

const withinLimit = (chunks) => {
  for (const chunk of chunks) assert.ok(countTokens(chunk) <= MAX_TOKENS, `${countTokens(chunk)} tokens`);
};

describe("chunking a page", () => {
  it("keeps a short page as one chunk", () => {
    assert.deepEqual(chunkPage([heading("Title"), paragraph(1, 2)]), [`Title\n\n${sentence(1)} ${sentence(2)}`]);
  });

  it("gives no chunks for an empty page", () => {
    assert.deepEqual(chunkPage([]), []);
  });

  it("makes chunks of about 300 to 500 tokens", () => {
    for (const count of [12, 20, 31, 47]) {
      const chunks = chunkPage(Array.from({ length: count }, (_, i) => paragraph(i * 5, 5)));
      assert.ok(chunks.length > 1);
      withinLimit(chunks);
      for (const chunk of chunks) assert.ok(countTokens(chunk) >= 250, `${countTokens(chunk)} tokens`);
    }
  });

  it("repeats the end of a chunk at the start of the next, and loses nothing", () => {
    const chunks = chunkPage([paragraph(0, 100)]);
    withinLimit(chunks);
    for (let i = 1; i < chunks.length; i++) {
      const last = chunks[i - 1].match(/Sentence number \d+ /g).at(-1);
      const overlap = chunks[i].slice(0, chunks[i].indexOf(last) + last.length);
      assert.ok(chunks[i].includes(last) && countTokens(overlap) <= 50);
    }
    for (let n = 0; n < 100; n++) assert.ok(chunks.some((chunk) => chunk.includes(sentence(n))), sentence(n));
  });

  it("breaks between paragraphs rather than inside them", () => {
    const paragraphs = Array.from({ length: 20 }, (_, i) => paragraph(i * 5, 5));
    for (const chunk of chunkPage(paragraphs)) assert.ok(paragraphs.some(({ text }) => chunk.endsWith(text)));
  });

  it("starts a new chunk at a heading and never ends with one", () => {
    const chunks = chunkPage([paragraph(0, 28), heading("Repayment terms"), paragraph(100, 28)]);
    assert.equal(chunks.length, 2);
    assert.ok(!chunks[0].includes("Repayment terms"));
    assert.ok(chunks[1].includes("\n\nRepayment terms\n\n"));
  });

  it("splits text without sentences or spaces", () => {
    withinLimit(chunkPage([{ heading: false, text: "word ".repeat(3000).trim() }]));
    withinLimit(chunkPage([{ heading: false, text: "a8Zk3q".repeat(3000) }]));
    withinLimit(chunkPage([{ heading: false, text: "मुझे ऋण की जानकारी चाहिए। ".repeat(300) }]));
    withinLimit(chunkPage([{ heading: false, text: "这是一份贷款合同的说明".repeat(300) }]));
  });

  it("reads tokenizer markers as plain text", () => {
    assert.deepEqual(chunkPage([{ heading: false, text: "See <|endoftext|> here" }]), ["See <|endoftext|> here"]);
  });
});
