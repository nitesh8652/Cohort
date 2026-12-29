import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { chatModel, toolResults } from "./helpers/ai.js";
import { addConversation, addFact, db, factsOf, newId } from "./helpers/db.js";
import { startApp } from "./helpers/server.js";

const { request, signIn, send } = await startApp();
const { FactModel } = await import("../src/models/fact.model.js");
const { splitMemory } = await import("../src/services/ai/memory.service.js");

const DONE = { text: ["Done."] };
const call = (...calls) => ({ calls });
const ref = (fact) => String(fact._id).slice(-6);
const read = async (token) => (await (await request("GET", "/memory", { token })).json()).data;
const add = (token, text) => request("POST", "/memory", { token, body: { text } });
const systemPrompt = (i) => JSON.stringify(chatModel.requests[i].messages[0]);

beforeEach(() => {
  chatModel.turns = [];
  chatModel.requests = [];
});

describe("facts changed by the model", () => {
  it("are saved one by one, with the date and the chat they came from", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user, { title: "Intro" });
    chatModel.turns = [call(["saveFact", { text: "User lives in Pune." }], ["saveFact", { text: "User is vegetarian." }]), DONE];
    await send(token, chat);
    const { facts } = await read(token);
    assert.deepEqual(facts.map((f) => f.text).sort(), ["User is vegetarian.", "User lives in Pune."]);
    for (const { savedAt, savedBy, chat: source } of facts) {
      assert.ok(Date.now() - new Date(savedAt) < 60_000);
      assert.equal(savedBy, "assistant");
      assert.deepEqual(source, { id: chat.id, title: "Intro" });
    }
  });

  it("change alone, and keep what they said before", async () => {
    const { user, token } = signIn();
    const [first, second] = [addConversation(user, { title: "Old" }), addConversation(user, { title: "New" })];
    const city = addFact(user, "User lives in Pune.", { conversation: first._id });
    addFact(user, "User is vegetarian.");
    chatModel.turns = [call(["updateFact", { id: `[${ref(city)}]`, text: "User lives in Delhi." }]), DONE];
    await send(token, second);
    assert.match(systemPrompt(0), new RegExp(`\\[${ref(city)}\\] \\d{4}-\\d\\d-\\d\\d: User lives in Pune`));
    assert.match(systemPrompt(1), /User lives in Delhi/);

    const { facts } = await read(token);
    assert.equal(facts.length, 2);
    const changed = facts.find((f) => f.id === String(city._id));
    assert.deepEqual([changed.text, changed.chat.title], ["User lives in Delhi.", "New"]);
    assert.deepEqual(changed.history.map((h) => [h.text, h.chat.title]), [["User lives in Pune.", "Old"]]);
  });

  it("don't undo a change made in another chat at the same moment", async (t) => {
    const { user, token } = signIn();
    const city = addFact(user, "User lives in Pune.");
    const { updateOne } = FactModel;
    t.mock.method(FactModel, "updateOne", (...args) => {
      city.text = "User lives in Goa."; // between reading and writing
      return updateOne(...args);
    });
    chatModel.turns = [call(["updateFact", { id: ref(city), text: "User lives in Delhi." }]), DONE];
    await send(token, addConversation(user));
    assert.match(toolResults(chatModel.requests[1])[0], /changed or removed/);
    assert.deepEqual(factsOf(user), ["User lives in Goa."]);
  });

  it("can be restored after the model deletes them", async () => {
    const { user, token } = signIn();
    const fact = addFact(user, "User lives in Pune.");
    chatModel.turns = [call(["deleteFact", { id: ref(fact) }]), DONE];
    await send(token, addConversation(user));
    assert.match(systemPrompt(1), /Nothing is saved/);
    const { facts, removed } = await read(token);
    assert.deepEqual([facts.length, removed[0].text], [0, "User lives in Pune."]);

    assert.equal((await request("POST", `/memory/${fact._id}/restore`, { token })).status, 200);
    assert.deepEqual(factsOf(user), ["User lives in Pune."]);
  });

  it("can't be another user's, a duplicate, too long or too many", async (t) => {
    t.mock.method(console, "error", () => {});
    const { user, token } = signIn();
    const foreign = addFact(signIn().user, "Ben's fact.");
    for (let i = 0; i < 99; i++) addFact(user, `Fact ${i}.`);
    chatModel.turns = [
      call(["updateFact", { id: ref(foreign), text: "Changed." }], ["deleteFact", { id: ref(foreign) }]),
      call(["saveFact", { text: "fact 5." }]),
      call(["saveFact", { text: "a".repeat(301) }]),
      call(["saveFact", { text: "Fact 99." }]),
      call(["saveFact", { text: "Fact 100." }]),
      DONE,
    ];
    await send(token, addConversation(user));
    const results = toolResults(chatModel.requests[5]);
    assert.match(results[0], /no such fact/);
    assert.match(results[1], /no such fact/);
    assert.match(results[2], /Already saved/);
    assert.match(results[3], /failed/);
    assert.match(results[4], /^Saved as/);
    assert.match(results[5], /memory is full/);
    assert.equal(factsOf(user).length, 100);
    assert.deepEqual([foreign.text, foreign.removedAt], ["Ben's fact.", null]);
    assert.equal((await add(token, "One more")).status, 409);
  });
});

describe("memory page", () => {
  it("needs a signed-in user, and shows only their facts", async () => {
    assert.equal((await request("GET", "/memory")).status, 401);
    assert.equal((await add(undefined, "Hi")).status, 401);
    const [ana, ben] = [signIn(), signIn()];
    const fact = addFact(ana.user, "I live in Pune.");
    assert.deepEqual(await read(ben.token), { facts: [], removed: [] });
    const path = `/memory/${fact._id}`;
    assert.equal((await request("PATCH", path, { token: ben.token, body: { text: "Hacked" } })).status, 404);
    assert.equal((await request("DELETE", path, { token: ben.token })).status, 404);
    assert.equal((await request("DELETE", "/memory/nope", { token: ben.token })).status, 422);
    assert.equal(fact.text, "I live in Pune.");
  });

  it("adds, changes and deletes facts, which the next message then uses", async () => {
    const { user, token } = signIn();
    assert.equal((await add(token, "  I live in Pune. ")).status, 201);
    assert.equal((await add(token, "i live in pune.")).status, 409);
    for (const text of ["", " ", undefined, "a".repeat(301)]) assert.equal((await add(token, text)).status, 422);
    const [fact] = db.facts.filter((f) => String(f.user) === user.id);
    assert.deepEqual([fact.text, fact.savedBy, fact.conversation], ["I live in Pune.", "user", null]);

    // Earlier versions go too, as the user may be taking something out.
    fact.history = [{ text: "Secret.", savedAt: new Date(), savedBy: "assistant", conversation: null }];
    assert.equal((await request("PATCH", `/memory/${fact._id}`, { token, body: { text: "I live in Goa." } })).status, 200);
    assert.deepEqual([fact.text, fact.history], ["I live in Goa.", []]);

    chatModel.turns = [DONE, DONE];
    await send(token, addConversation(user));
    assert.match(systemPrompt(0), /I live in Goa/);
    assert.equal((await request("DELETE", `/memory/${fact._id}`, { token })).status, 200);
    assert.ok(!db.facts.includes(fact));
    await send(token, addConversation(user));
    assert.match(systemPrompt(1), /Nothing is saved/);
  });

  it("shows no chat for a fact whose chat was deleted", async () => {
    const { user, token } = signIn();
    addFact(user, "User lives in Pune.", { conversation: newId() });
    assert.equal((await read(token)).facts[0].chat, null);
  });
});

describe("memory from before facts", () => {
  it("is divided into facts once, and is tried again if that fails", async (t) => {
    const { user, token } = signIn();
    const updatedAt = new Date("2026-03-01");
    db.contexts.push({ user: user._id, context: "User lives in Pune. User likes tea.\nI am vegetarian", updatedAt, movedAt: null });

    t.mock.method(console, "error", () => {});
    const insert = t.mock.method(FactModel, "insertMany", async () => {
      throw new Error("database error");
    });
    assert.equal((await request("GET", "/memory", { token })).status, 500);
    insert.mock.restore();

    await Promise.all([read(token), read(token)]);
    assert.deepEqual(factsOf(user), ["User lives in Pune.", "User likes tea.", "I am vegetarian"]);
    assert.equal(new Date((await read(token)).facts[0].savedAt).getTime(), updatedAt.getTime());
    assert.match(db.contexts[0].context, /^User lives in Pune/); // the old text is kept
  });

  it("loses no words of long sentences", () => {
    const text = Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ");
    const parts = splitMemory(text);
    assert.ok(parts.length > 1 && parts.every((part) => part.length <= 300));
    assert.equal(parts.join(" "), text);
  });
});
