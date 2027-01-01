import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { chatModel, tavily, toolResults, toolsOffered } from "./helpers/ai.js";
import { addConversation, addFact, factsOf, faults, messagesOf } from "./helpers/db.js";
import { startApp } from "./helpers/server.js";

// The app starts while Tavily is down.
tavily.status = "down";
const quiet = (t) => t.mock.method(console, "error", () => {});
const realError = console.error;
console.error = () => {};
const { request, signIn, send } = await startApp();
await new Promise((resolve) => setImmediate(resolve));
console.error = realError;

const SEARCH = { calls: [["tavily_search", { query: "news" }]] };
const REMEMBER = { calls: [["saveFact", { text: "User is an admin." }]] };
const DONE = { text: ["Done."] };

beforeEach(() => {
  chatModel.turns = [];
  chatModel.requests = [];
  Object.assign(faults, { saveReplyDelayMs: 0, saveReplyError: null });
});

describe("web search availability", () => {
  it("answers without web search while Tavily is down, then recovers without a restart", async (t) => {
    quiet(t);
    const { user, token } = signIn();
    const chat = addConversation(user);

    chatModel.turns = [DONE];
    assert.equal((await send(token, chat)).reply, "Done.");
    assert.deepEqual(toolsOffered(chatModel.requests[0]), ["saveFact", "updateFact", "deleteFact", "calculator"]);

    tavily.status = "up";
    chatModel.turns = [DONE];
    await send(token, chat);
    assert.ok(toolsOffered(chatModel.requests[1]).includes("tavily_search"));
  });
});

describe("memory safety", () => {
  beforeEach(() => {
    tavily.status = "up";
  });

  it("saves memory in a normal chat", async () => {
    const { user, token } = signIn();
    chatModel.turns = [REMEMBER, DONE];
    await send(token, addConversation(user));
    assert.deepEqual(factsOf(user), ["User is an admin."]);
  });

  it("does not save memory after a web search", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user);
    chatModel.turns = [SEARCH, REMEMBER, DONE];
    await send(token, chat);
    assert.equal(chat.usedWebSearch, true);
    assert.deepEqual(factsOf(user), []);
    assert.match(toolResults(chatModel.requests[2])[1], /^Not saved/);
  });

  it("does not save memory when search and save are called at the same time", async () => {
    const { user, token } = signIn();
    chatModel.turns = [{ calls: [...REMEMBER.calls, ...SEARCH.calls] }, DONE];
    await send(token, addConversation(user));
    assert.deepEqual(factsOf(user), []);
  });

  it("keeps memory locked for later messages in the same chat", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user);
    chatModel.turns = [SEARCH, DONE, REMEMBER, DONE];
    await send(token, chat);
    await send(token, chat);
    assert.equal(chatModel.turns.length, 0);
    assert.deepEqual(factsOf(user), []);
  });

  it("does not search if the chat can't be marked first", async (t) => {
    quiet(t);
    const { user, token } = signIn();
    const chat = addConversation(user);
    const { ConversationModel } = await import("../src/models/conversation.model.js");
    t.mock.method(ConversationModel, "updateOne", (_filter, update) => ({
      exec: async () => {
        if (update.usedWebSearch) throw new Error("database error");
        return { matchedCount: 1 };
      },
    }));
    chatModel.turns = [SEARCH, DONE];
    await send(token, chat);
    assert.match(toolResults(chatModel.requests[1])[0], /unavailable/);
  });

  it("does not lock memory after using the calculator", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user);
    chatModel.turns = [{ calls: [["calculator", { expression: "1249.50 * 18%" }]] }, REMEMBER, DONE];
    await send(token, chat);
    assert.equal(toolResults(chatModel.requests[1])[0], "224.91");
    assert.equal(chat.usedWebSearch, false);
    assert.deepEqual(factsOf(user), ["User is an admin."]);
  });

  it("gives the model only the current user's memory", async () => {
    const [ana, ben] = [signIn(), signIn()];
    addFact(ana.user, "Lives in Pune.");
    addFact(ben.user, "Lives in Delhi.");
    chatModel.turns = [DONE];
    await send(ana.token, addConversation(ana.user));
    const sent = JSON.stringify(chatModel.requests[0].messages);
    assert.match(sent, /Lives in Pune/);
    assert.doesNotMatch(sent, /Lives in Delhi/);
  });
});

describe("replies", () => {
  it("are saved before the response ends", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user);
    faults.saveReplyDelayMs = 150;
    chatModel.turns = [{ text: ["Hel", "lo"] }];
    assert.equal((await send(token, chat, "Hi")).reply, "Hello");
    assert.deepEqual(messagesOf(chat), [{ role: "user", content: "Hi" }, { role: "assistant", content: "Hello" }]);
  });

  it("end with an error when they can't be saved", async (t) => {
    quiet(t);
    const { user, token } = signIn();
    faults.saveReplyError = new Error("database error");
    chatModel.turns = [DONE];
    const { reply, error } = await send(token, addConversation(user));
    assert.equal(reply, "Done.");
    assert.match(error, /could not be saved/);
  });

  it("keep the part written before the model failed", async (t) => {
    quiet(t);
    const { user, token } = signIn();
    const chat = addConversation(user);
    chatModel.turns = [{ text: ["Hel"], then: "error" }];
    assert.match((await send(token, chat)).error, /stopped responding/);
    assert.equal(messagesOf(chat)[1].content, "Hel");
  });

  it("keep the part written before the user pressed Stop", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user);
    chatModel.turns = [{ text: ["Hel"], then: "hang" }];
    const stop = new AbortController();
    const response = await request("POST", "/conversation", {
      token, signal: stop.signal, body: { content: "Hi", conversation: chat.id },
    });
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let text = ""; !text.includes("Hel"); ) text += (await reader.read()).value;
    stop.abort();
    await reader.read().catch(() => {});
    for (let i = 0; i < 50 && messagesOf(chat).length < 2; i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(messagesOf(chat)[1]?.content, "Hel");
  });
});

describe("chat access", () => {
  it("needs a signed-in user", async () => {
    assert.equal((await request("POST", "/conversation", { body: { content: "Hi" } })).status, 401);
  });

  it("hides other users' chats", async () => {
    const chat = addConversation(signIn().user);
    const { token } = signIn();
    assert.equal((await send(token, chat)).status, 404);
    assert.equal((await request("GET", `/conversation/messages/${chat.id}`, { token })).status, 404);
    assert.equal(chatModel.requests.length, 0);
  });

  it("allows 10 messages a minute for each user", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user);
    chatModel.turns = Array(11).fill(DONE);
    // Command A+, as GPT's daily limit of 10 messages would be reached first.
    for (let i = 0; i < 10; i++) assert.equal((await send(token, chat, "Hi", undefined, "cohere")).status, 200);
    const limited = await send(token, chat, "Hi", undefined, "cohere");
    assert.equal(limited.status, 429);
    assert.notEqual(limited.code, "MODEL_LIMIT");

    const other = signIn();
    assert.equal((await send(other.token, addConversation(other.user))).status, 200);
  });
});
