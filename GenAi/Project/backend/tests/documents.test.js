import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { CohereEmbeddings } from "@langchain/cohere";
import { addUser } from "./helpers/db.js";
import { makePdf } from "./helpers/pdf.js";

const uploads = await mkdtemp(path.join(tmpdir(), "uploads-"));
process.env.UPLOAD_DIR = uploads; // before the app reads it
after(() => rm(uploads, { recursive: true, force: true }));

const { default: app } = await import("../src/app.js");
const { signAccessToken } = await import("../src/utils/jwt.js");
const { DocumentModel } = await import("../src/models/document.model.js");
const { DocumentChunkModel } = await import("../src/models/documentChunk.model.js");
const { countTokens } = await import("../src/services/document/chunk.service.js");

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
DocumentModel.updateOne = ({ _id }, update) => exec(() => store.documents.find((d) => same(d._id, _id)).set(update));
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

  it("may be exactly 3 MB but not a byte more", async () => {
    const { headers } = signIn();
    const largest = makePdf([["Hello there."]], { size: 3 * MB });
    assert.equal(largest.length, 3 * MB);
    const accepted = await upload(headers, largest);
    assert.equal(accepted.status, 202);
    assert.equal((await finished(headers, accepted.data.document.id)).status, "ready");

    const rejected = await upload(headers, makePdf([["Hello there."]], { size: 3 * MB + 1 }));
    assert.equal(rejected.status, 413);
    assert.equal(rejected.message, "File must be at most 3 MB");
    assert.equal(store.documents.length, 1);
  });

  it("must be PDFs by name, type and content", async () => {
    const { headers } = signIn();
    const pdf = makePdf([["Hello there."]]);
    assert.equal((await upload(headers, pdf, { name: "report.exe" })).status, 415);
    assert.equal((await upload(headers, pdf, { type: "text/plain" })).status, 415);
    assert.equal((await upload(headers, "just some text")).status, 415);
    assert.equal(store.documents.length, 0);
  });

  it("must be sent as one file in the right field", async () => {
    const { headers } = signIn();
    assert.equal((await upload(headers, null)).status, 422);
    assert.equal((await upload(headers, makePdf([["Hi."]]), { field: "other" })).status, 400);
    const broken = await fetch(url(), { method: "POST", headers: { ...headers, "content-type": "multipart/form-data" }, body: "x" });
    assert.equal(broken.status, 400);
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
