import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { CohereEmbeddings } from "@langchain/cohere";
import "./helpers/ai.js";
import { addDocument, addUser, db } from "./helpers/db.js";

const { findChunks, mergeRankings, reranker } = await import("../src/services/document/search.service.js");
const { DocumentChunkModel } = await import("../src/models/documentChunk.model.js");

const quiet = (t) => t.mock.method(console, "error", () => {});
const texts = (chunks) => chunks.map(({ text }) => text);

/** 40 chunks. The vector search finds only the first 25, so the code is out of its reach. */
function setUp() {
  const user = addUser();
  const pages = Array.from({ length: 40 }, (_, i) => [i + 1, i === 39 ? "Pump PX-7731-B costs 90." : `Part ${i}.`]);
  const document = addDocument(user, pages);
  return { userId: user.id, documentIds: [document._id], limit: 8 };
}

describe("hybrid search", () => {
  beforeEach(() => {
    db.searches = [];
  });

  it("finds a code that the vector search misses, and lets the reranker order the results", async (t) => {
    const options = setUp();
    const rerank = t.mock.method(reranker.client, "rerank", async ({ documents }) => ({
      results: [documents.findIndex((text) => text.includes("PX-7731-B")), 0].map((index) => ({ index, relevanceScore: 1 })),
    }));
    assert.deepEqual(texts(await findChunks("px-7731-b", options)), ["Pump PX-7731-B costs 90.", "Part 0."]);
    const [{ documents, topN }] = rerank.mock.calls[0].arguments;
    assert.equal(documents.length, 26);
    assert.equal(topN, 8);
  });

  it("still finds the code when the reranker fails", async (t) => {
    quiet(t);
    t.mock.method(reranker.client, "rerank", async () => {
      throw new Error("rate limited");
    });
    const found = texts(await findChunks("PX-7731-B", setUp()));
    assert.equal(found.length, 8);
    assert.ok(found.slice(0, 2).includes("Pump PX-7731-B costs 90."));
  });

  it("uses the other search when one fails, and fails only when both do", async (t) => {
    quiet(t);
    const options = setUp();
    const embed = t.mock.method(CohereEmbeddings.prototype, "embedQuery", async () => {
      throw new Error("no vectors");
    });
    assert.deepEqual(texts(await findChunks("PX-7731-B", options)), ["Pump PX-7731-B costs 90."]);

    t.mock.method(DocumentChunkModel, "aggregate", () => {
      throw new Error("no database");
    });
    await assert.rejects(findChunks("PX-7731-B", options), /no vectors/);
    embed.mock.restore();
  });

  it("looks only in the given files of the user, in both searches", async () => {
    const options = setUp();
    const other = addUser();
    addDocument(other, [[1, "Secret PX-7731-B."]]);
    addDocument({ _id: db.users.find((u) => u.id === options.userId)._id }, [[1, "Other chat PX-7731-B."]]);
    await findChunks("PX-7731-B", { ...options, limit: 100 }).then((found) =>
      assert.deepEqual(texts(found).filter((text) => text.includes("PX")), ["Pump PX-7731-B costs 90."]),
    );
    assert.equal(db.searches.length, 2);
  });

  it("puts a chunk found by both searches first", () => {
    const [a, b, c] = ["a", "b", "c"].map((_id) => ({ _id }));
    assert.deepEqual(mergeRankings([[a, b], [c, { ...b }]]).map(({ _id }) => _id), ["b", "a", "c"]);
  });
});
