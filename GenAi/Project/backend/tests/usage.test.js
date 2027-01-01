import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CHAT_URLS, chatModel } from "./helpers/ai.js";
import { addConversation, addDocument, db, faults, messagesOf } from "./helpers/db.js";
import { startApp } from "./helpers/server.js";

const { request, signIn, send } = await startApp();
const { getUsage, reserveUsage } = await import("../src/services/ai/usage.service.js");
const { chatModels } = await import("../src/services/ai/main.service.js");

const DONE = { text: ["Done."] };
const used = async (user) => {
  const { usage } = await getUsage(user.id);
  return { openai: usage.openai.used, cohere: usage.cohere.used };
};
const addUsed = (user, id, amount) => {
  const day = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  db.usage.push({ user: user.id, model: id, day, used: amount });
};

beforeEach(() => {
  chatModel.turns = [];
  chatModel.requests = [];
});
afterEach(() => {
  faults.usageError = null;
});

describe("daily limits", () => {
  it("allow 10 messages with GPT, questions and replies each counting, and then only the other model", async () => {
    const [ana, ben] = [signIn(), signIn()];
    const chat = addConversation(ana.user);
    chatModel.turns = Array.from({ length: 7 }, () => DONE);
    for (let i = 0; i < 5; i++) assert.equal((await send(ana.token, chat, "Hi", undefined, "openai")).status, 200);
    const refused = await send(ana.token, chat, "Hi", undefined, "openai");
    assert.deepEqual([refused.status, refused.code], [429, "MODEL_LIMIT"]);
    assert.match(refused.message, /GPT-5\.4 mini/);
    assert.equal((await used(ana.user)).openai, 10);
    assert.equal((await send(ana.token, chat, "Hi", undefined, "cohere")).status, 200);
    assert.equal((await send(ben.token, addConversation(ben.user), "Hi", undefined, "openai")).status, 200);
  });

  it("count the tokens of the message and the reply with Command A+, and stop at the limit", async () => {
    const { user, token } = signIn();
    chatModel.turns = [{ text: ["one two ", "three four"] }, DONE];
    await send(token, addConversation(user), "alpha beta", undefined, "cohere");
    const { cohere } = await used(user);
    assert.ok(cohere >= 6 && cohere <= 8, String(cohere));

    db.usage.find((u) => u.user === user.id && u.model === "cohere").used = 9_999;
    assert.equal((await send(token, addConversation(user), "alpha beta", undefined, "cohere")).status, 200);
    const over = (await used(user)).cohere;
    assert.ok(over >= 10_000);
    assert.equal((await send(token, addConversation(user), "alpha beta", undefined, "cohere")).code, "MODEL_LIMIT");
    assert.equal((await used(user)).cohere, over);
  });

  it("keep nothing of a refused message, so it can be sent again", async () => {
    const { user, token } = signIn();
    addUsed(user, "openai", 10);
    const document = addDocument(user, [[1, "Text."]]);
    const chats = db.conversations.length;
    assert.equal((await send(token, null, "Hi", [document._id], "openai")).status, 429);
    const chat = addConversation(user);
    assert.equal((await send(token, chat, "Hi", [document._id], "openai")).status, 429);
    assert.equal(db.conversations.length, chats + 1);
    assert.deepEqual([messagesOf(chat).length, chat.documents.length, chatModel.requests.length], [0, 0, 0]);
    chatModel.turns = [DONE];
    assert.equal((await send(token, chat, "Hi", [document._id], "cohere")).status, 200);
  });

  it("give the last message to only one of two sent at once", async () => {
    const { user, token } = signIn();
    addUsed(user, "openai", 8);
    chatModel.turns = [DONE, DONE];
    const replies = await Promise.all([1, 2].map(() => send(token, addConversation(user), "Hi", undefined, "openai")));
    assert.deepEqual(replies.map((r) => r.status).sort(), [200, 429]);
    assert.equal((await used(user)).openai, 10);
  });

  it("don't count a message the model never answered, and say when Cohere itself refuses", async (t) => {
    t.mock.method(console, "error", () => {});
    const { user, token } = signIn();
    const { fetch } = globalThis;
    let status = 400;
    t.mock.method(globalThis, "fetch", (input, init) =>
      CHAT_URLS.includes(String(input?.url ?? input)) ? Promise.resolve(new Response("{}", { status })) : fetch(input, init),
    );
    assert.equal((await send(token, null, "Hi", undefined, "cohere")).status, 502);
    status = 429;
    const refused = await send(token, null, "Hi", undefined, "cohere");
    assert.deepEqual([refused.status, refused.code], [429, "MODEL_LIMIT"]);
    assert.match(refused.message, /all users/);
    assert.deepEqual(await used(user), { openai: 0, cohere: 0 });
  });

  it("count a reply that broke off", async (t) => {
    t.mock.method(console, "error", () => {});
    const { user, token } = signIn();
    chatModel.turns = [{ text: ["one two three four five six seven eight"], then: "error" }];
    assert.ok((await send(token, addConversation(user), "Hi", undefined, "cohere")).error);
    assert.ok((await used(user)).cohere >= 9);
  });

  it("refuse messages when the use can't be counted", async (t) => {
    t.mock.method(console, "error", () => {});
    const { user, token } = signIn();
    faults.usageError = new Error("no database");
    assert.equal((await send(token, addConversation(user), "Hi")).status, 500);
    assert.equal(chatModel.requests.length, 0);
  });

  it("start again at midnight in India", async (t) => {
    const { user } = signIn();
    const gpt = chatModels.find(({ id }) => id === "openai");
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-29T23:59:00+05:30") });
    for (let i = 0; i < 5; i++) await reserveUsage(user.id, gpt, "Hi");
    await assert.rejects(reserveUsage(user.id, gpt, "Hi"), { statusCode: 429 });
    assert.equal((await getUsage(user.id)).resetsAt.toISOString(), "2026-12-29T18:30:00.000Z");
    t.mock.timers.setTime(Date.parse("2026-12-30T00:00:00+05:30"));
    assert.equal((await used(user)).openai, 0);
    await reserveUsage(user.id, gpt, "Hi");
  });
});

it("says when a reply was cut off, and limits its length", async () => {
  const { user, token } = signIn();
  const chat = addConversation(user);
  chatModel.turns = [{ text: ["A long"], finish: "length" }];
  assert.match((await send(token, chat, "Hi")).reply, /^A long\n\n\*This reply was cut off/);
  assert.match(messagesOf(chat).at(-1).content, /cut off/);
  const { max_completion_tokens, max_tokens } = chatModel.requests[0];
  assert.equal(max_completion_tokens ?? max_tokens, 3000);
  assert.equal((await request("GET", "/conversation/models", {})).status, 401);
});
