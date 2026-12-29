import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { CohereEmbeddings } from "@langchain/cohere";
import { addUser } from "./helpers/db.js";
import { makeJpeg, makePdf, makeScan } from "./helpers/pdf.js";

const uploads = await mkdtemp(path.join(tmpdir(), "uploads-"));
process.env.UPLOAD_DIR = uploads; // before the app reads it
after(() => rm(uploads, { recursive: true, force: true }));

const { default: app } = await import("../src/app.js");
const { signAccessToken } = await import("../src/utils/jwt.js");
const { DocumentModel } = await import("../src/models/document.model.js");
const { DocumentChunkModel } = await import("../src/models/documentChunk.model.js");
const { countTokens } = await import("../src/services/document/chunk.service.js");

const { cohere } = await import("../src/services/document/ocr.service.js");

const MB = 1024 * 1024;
const store = { documents: [], chunks: [], createError: null };
const same = (a, b) => String(a) === String(b);
const exec = (run) => ({ exec: async () => run() });

// Only driver-level calls are faked, so schema validation still runs.
DocumentModel.collection.insertOne = async (doc) => {
  if (store.createError) throw store.createError;
  store.documents.push(DocumentModel.hydrate(doc));
  return { acknowledged: true, insertedId: doc._id };
};
DocumentModel.findOne = ({ _id, user }) =>
  exec(() => store.documents.find((d) => same(d._id, _id) && same(d.user, user)) ?? null);
DocumentModel.updateOne = ({ _id }, update) => exec(() => store.documents.find((d) => same(d._id, _id))?.set(update) ? { matchedCount: 1 } : { matchedCount: 0 });
DocumentModel.deleteMany = ({ _id }) =>
  exec(() => {
    store.documents = store.documents.filter((d) => !_id.$in.some((id) => same(id, d._id)));
  });
DocumentChunkModel.insertMany = async (chunks) => {
  for (const chunk of chunks) await new DocumentChunkModel(chunk).validate();
  store.chunks.push(...chunks);
};
DocumentChunkModel.deleteMany = ({ document }) =>
  exec(() => {
    store.chunks = store.chunks.filter((c) => !document.$in.some((id) => same(id, c.document)));
  });

const embedDocuments = CohereEmbeddings.prototype.embedDocuments;
CohereEmbeddings.prototype.embedDocuments = async (texts) => texts.map((_, i) => [i]);
after(() => {
  CohereEmbeddings.prototype.embedDocuments = embedDocuments;
});

const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
after(() => {
  server.closeAllConnections();
  server.close();
});

const url = () => `http://127.0.0.1:${server.address().port}/api/v1/documents`;
const signIn = () => {
  const user = addUser();
  return { user, headers: { authorization: `Bearer ${signAccessToken({ id: user.id, email: user.email })}` } };
};

async function upload(headers, content, { name = "report.pdf", type = "application/pdf", field = "file" } = {}) {
  const body = new FormData();
  if (content) body.append(field, new Blob([content], { type }), name);
  const response = await fetch(url(), { method: "POST", headers, body });
  return { status: response.status, ...(await response.json()) };
}

async function finished(headers, id) {
  for (let i = 0; i < 200; i++) {
    const { data } = await (await fetch(`${url()}/${id}`, { headers })).json();
    if (data.document.status !== "processing") return data.document;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("still processing");
}

const longText = (topic) =>
  Array.from({ length: 12 }, (_, p) => Array.from({ length: 5 }, (_, s) => `Fact ${p}.${s} is about ${topic} and nothing else.`).join(" "));

describe("documents", () => {
  beforeEach(() => {
    store.documents = [];
    store.chunks = [];
    store.createError = null;
  });

  it("are saved, recorded and turned into chunks that each belong to one page", async () => {
    const { user, headers } = signIn();
    const pdf = makePdf([[{ heading: "Apples" }, ...longText("apples")], [], longText("bananas")]);
    const { status, data } = await upload(headers, pdf, { name: "résumé 2026.pdf" });

    assert.equal(status, 202);
    assert.equal(data.document.status, "processing");
    assert.equal(data.document.fileName, "résumé 2026.pdf");
    assert.equal(data.document.size, pdf.length);
    assert.equal(String(store.documents[0].user), user.id);
    assert.deepEqual(await readFile(path.join(uploads, `${data.document.id}.pdf`)), pdf);

    const done = await finished(headers, data.document.id);
    assert.equal(done.error, null);
    assert.equal(done.status, "ready");
    assert.equal(done.pageCount, 3);
    assert.equal(done.chunkCount, store.chunks.length);

    assert.ok(store.chunks.length >= 4);
    assert.deepEqual([...new Set(store.chunks.map((c) => c.pageNumber))], [1, 3]);
    assert.ok(store.chunks[0].text.startsWith("Apples\n\nFact 0.0"));
    store.chunks.forEach((chunk, i) => {
      assert.ok(same(chunk.document, data.document.id) && same(chunk.user, user.id));
      assert.equal(chunk.fileName, "résumé 2026.pdf");
      assert.equal(chunk.chunkIndex, i);
      assert.deepEqual(chunk.embedding, [i]);
      assert.ok(countTokens(chunk.text) <= 500);
      assert.equal(chunk.text.includes(chunk.pageNumber === 1 ? "bananas" : "apples"), false);
    });
  });

  it("may be exactly 10 MB for a PDF, or 2 MB for text, but not a byte more", async () => {
    const { headers } = signIn();
    const largest = makePdf([["Hello there."]], { size: 10 * MB });
    assert.equal(largest.length, 10 * MB);
    const accepted = await upload(headers, largest);
    assert.equal(accepted.status, 202);
    assert.equal((await finished(headers, accepted.data.document.id)).status, "ready");

    const rejected = await upload(headers, makePdf([["Hello there."]], { size: 10 * MB + 1 }));
    assert.equal(rejected.status, 413);
    assert.equal(rejected.message, "File must be at most 10 MB");
    const text = await upload(headers, "a".repeat(2 * MB + 1), { name: "a.txt", type: "text/plain" });
    assert.deepEqual([text.status, text.message], [413, "File must be at most 2 MB"]);
    assert.equal(store.documents.length, 1);
  });

  it("must match a supported type by name, type and content", async () => {
    const { headers } = signIn();
    const pdf = makePdf([["Hello there."]]);
    assert.equal((await upload(headers, pdf, { name: "report.exe" })).status, 415);
    assert.equal((await upload(headers, pdf, { type: "text/plain" })).status, 415);
    assert.equal((await upload(headers, "just some text")).status, 415);
    assert.equal((await upload(headers, "not a zip", { name: "a.docx", type: "" })).status, 415);
    assert.equal((await upload(headers, Buffer.from([0, 1, 2]), { name: "a.txt", type: "text/plain" })).status, 415);
    assert.match((await upload(headers, "x", { name: "a.doc", type: "application/msword" })).message, /Save it as \.docx/);
    assert.match((await upload(headers, "x", { name: "a.xls", type: "application/vnd.ms-excel" })).message, /Save it as \.xlsx/);
    assert.equal((await upload(headers, Buffer.from([0, 1, 2]), { name: "a.csv", type: "text/csv" })).status, 415);
    assert.equal(store.documents.length, 0);
  });

  it("can be CSV files, also when Windows calls them Excel files", async () => {
    const { headers } = signIn();
    for (const type of ["text/csv", "application/vnd.ms-excel"]) {
      const { data } = await upload(headers, "Name,Age\nAna,23", { name: "staff.csv", type });
      const done = await finished(headers, data.document.id);
      assert.deepEqual([done.status, done.unit, done.mimeType], ["ready", "section", "text/csv"]);
    }
    assert.equal(store.chunks[0].text, "Row 1 — Name | Age\n\nRow 2 — Name: Ana; Age: 23");
  });

  const parsed = (content, finishReason = "COMPLETE") => ({ pages: [{ type: "markdown", index: 0, markdown: { content } }], finishReason });

  it("can be scans, where only the scanned pages are recognized and pages stay in order", async (t) => {
    let calls = 0;
    const parse = t.mock.method(cohere.v2, "parse", async () => {
      const call = ++calls;
      await new Promise((resolve) => setTimeout(resolve, call === 1 ? 60 : 1)); // the first page is the slowest
      return parsed(`# Scan ${call}\n\nText ${call}.`);
    });
    const { headers } = signIn();
    const typed = longText("typed text").join(" ");
    const { data } = await upload(headers, makeScan(["scan", typed, "scan", ""]), { name: "scan.pdf" });
    const done = await finished(headers, data.document.id);
    assert.deepEqual([done.status, done.unit, done.pageCount], ["ready", "page", 4]);
    assert.equal(parse.mock.callCount(), 2);
    const { model, document } = parse.mock.calls[0].arguments[0];
    assert.equal(model, "parse-v5.1");
    assert.match(document.imageUrl, /^data:image\/jpeg;base64,\/9j\//); // a real JPEG was drawn
    const textOf = (page) => store.chunks.filter((c) => c.pageNumber === page).map((c) => c.text).join();
    assert.equal(textOf(1), "Scan 1\n\nText 1.");
    assert.match(textOf(2), /typed text/);
    assert.equal(textOf(3), "Scan 2\n\nText 2.");
  });

  it("can be images", async (t) => {
    t.mock.method(cohere.v2, "parse", async () => parsed("![A red house](img-0)\n\nFor sale", "MAX_TOKENS"));
    const { headers } = signIn();
    const { data } = await upload(headers, makeJpeg(), { name: "House.JPG", type: "image/jpeg" });
    assert.equal((await finished(headers, data.document.id)).status, "ready");
    assert.equal(store.chunks[0].text, "[Picture: A red house]\n\nFor sale\n\n[The rest of this page was too long to read.]");
    assert.equal((await upload(headers, "not an image", { name: "a.png", type: "image/png" })).status, 415);
    assert.match((await upload(headers, "x", { name: "a.heic", type: "image/heic" })).message, /Save it as \.jpg/);
  });

  it("fail with a clear reason when text recognition is down", async (t) => {
    t.mock.method(console, "error", () => {});
    t.mock.method(cohere.v2, "parse", async () => {
      throw Object.assign(new Error("secret detail"), { statusCode: 503 });
    });
    const { headers } = signIn();
    const { data } = await upload(headers, makeScan(["scan", "scan"]));
    const { status, error } = await finished(headers, data.document.id);
    assert.equal(status, "failed");
    assert.match(error, /could not be read right now/);
  });

  it("must be sent as one file in the right field", async () => {
    const { headers } = signIn();
    assert.equal((await upload(headers, null)).status, 422);
    assert.equal((await upload(headers, makePdf([["Hi."]]), { field: "other" })).status, 400);
    const broken = await fetch(url(), { method: "POST", headers: { ...headers, "content-type": "multipart/form-data" }, body: "x" });
    assert.equal(broken.status, 400);
  });

  it("can be text files, which are read in sections", async () => {
    const { headers } = signIn();
    const { data } = await upload(headers, "# Rules\n\nBe kind.", { name: "notes.md", type: "text/markdown" });
    const done = await finished(headers, data.document.id);
    assert.deepEqual([done.status, done.unit, done.pageCount], ["ready", "section", 1]);
    assert.equal(store.chunks[0].text, "# Rules\n\nBe kind.");
    assert.equal(store.chunks[0].unit, "section");
    assert.ok(existsSync(path.join(uploads, `${data.document.id}.md`)));

    const file = await fetch(`${url()}/${data.document.id}/file`, { headers });
    assert.equal(await file.text(), "# Rules\n\nBe kind.");
    assert.match(file.headers.get("content-disposition"), /^attachment/);
    assert.equal(file.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await fetch(`${url()}/${data.document.id}/file`, { headers: signIn().headers })).status, 404);
  });

  it("leave nothing behind when deleted, even while being processed", async (t) => {
    let embed;
    t.mock.method(CohereEmbeddings.prototype, "embedDocuments", (texts) => new Promise((resolve) => (embed = () => resolve(texts.map(() => [1])))));
    const { headers } = signIn();
    const { data } = await upload(headers, makePdf([["Hello there."]]));
    while (!embed) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal((await fetch(`${url()}/${data.document.id}`, { method: "DELETE", headers: signIn().headers })).status, 404);
    assert.equal((await fetch(`${url()}/${data.document.id}`, { method: "DELETE", headers })).status, 200);
    embed();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(store.documents.length, 0);
    assert.equal(store.chunks.length, 0);
    assert.equal(existsSync(path.join(uploads, `${data.document.id}.pdf`)), false);
  });

  it("need a signed-in user, and are only shown to their owner", async () => {
    assert.equal((await upload({}, makePdf([["Hi."]]))).status, 401);
    const { headers } = signIn();
    const { data } = await upload(headers, makePdf([["Hello there."]]));
    await finished(headers, data.document.id);
    assert.equal((await fetch(`${url()}/${data.document.id}`, { headers: signIn().headers })).status, 404);
    assert.equal((await fetch(`${url()}/nope`, { headers })).status, 422);
  });

  it("fail with a clear reason when there is no text or the file is damaged", async () => {
    const { headers } = signIn();
    const scanned = await upload(headers, makePdf([[], []]));
    const failed = await finished(headers, scanned.data.document.id);
    assert.equal(failed.status, "failed");
    assert.match(failed.error, /No text was found/);

    const damaged = await upload(headers, "%PDF-1.4 then nonsense");
    assert.match((await finished(headers, damaged.data.document.id)).error, /damaged/);
  });

  it("fail without leaving chunks or leaking details when embedding fails", async (t) => {
    t.mock.method(CohereEmbeddings.prototype, "embedDocuments", async () => {
      throw new Error("secret Cohere detail");
    });
    const { headers } = signIn();
    const { data } = await upload(headers, makePdf([["Hello there."]]));
    const failed = await finished(headers, data.document.id);
    assert.equal(failed.status, "failed");
    assert.doesNotMatch(failed.error, /Cohere/);
    assert.equal(store.chunks.length, 0);
  });

  it("leave no file behind when the record can't be created", async () => {
    store.createError = new Error("database down");
    const before = (await readdir(uploads)).length;
    assert.equal((await upload(signIn().headers, makePdf([["Hi."]]))).status, 500);
    assert.ok(existsSync(uploads));
    assert.equal((await readdir(uploads)).length, before);
  });

  it("are limited to 20 uploads per user per hour", async () => {
    const { headers } = signIn();
    for (let i = 0; i < 20; i++) assert.equal((await upload(headers, null)).status, 422);
    assert.equal((await upload(headers, null)).status, 429);
  });
});
