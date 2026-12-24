import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import "./helpers/ai.js";
import { addConversation, addUser, db, newId } from "./helpers/db.js";

const { embedMessages, isBroadQuestion, planSearch, recallFromOtherChats } = await import(
  "../src/services/ai/recall.service.js"
);

const DAY_MS = 24 * 60 * 60 * 1000;
const message = (role, content) => ({ _id: newId(), role, content });
const question = message("user", "What is the weather in Pune?");
const answer = message("assistant", "It is sunny, says the web page.");

describe("recall from other chats", () => {
  beforeEach(() => {
    db.embedded.length = 0;
    db.searches.length = 0;
  });

  it("stores both sides of a normal chat", async () => {
    await embedMessages([question, answer], addConversation(addUser()));
    assert.deepEqual(db.embedded, [String(question._id), String(answer._id)]);
  });

  it("never stores replies from a chat that used web search", async () => {
    await embedMessages([question, answer], addConversation(addUser(), { usedWebSearch: true }));
    assert.deepEqual(db.embedded, [String(question._id)]);
  });

  it("does not trust replies from chats older than the web search flag", async () => {
    await embedMessages([question, answer], addConversation(addUser(), { usedWebSearch: undefined }));
    assert.deepEqual(db.embedded, [String(question._id)]);
  });

  it("skips messages too short to be worth recalling", async () => {
    assert.equal(await embedMessages([message("user", "ok thanks")], addConversation(addUser())), 0);
  });

  it("searches only the user's own messages, outside the open chat", async () => {
    const user = addUser();
    const chat = addConversation(user);
    await recallFromOtherChats(user.id, chat.id, "home loan deposit amount");
    assert.equal(String(db.searches[0].filter.user), user.id);
    assert.equal(String(db.searches[0].filter.conversation.$ne), chat.id);
  });

  it("tells broad questions from ones with a topic", () => {
    assert.equal(isBroadQuestion("What did we discuss last week?"), true);
    assert.equal(isBroadQuestion("What did we discuss about the home loan?"), false);
    assert.equal(isBroadQuestion("What is a home loan?"), false);
  });

  it("turns a period into a date filter only for questions about the past", () => {
    const { since } = planSearch("what did we discuss about loans last week");
    assert.ok(Math.abs(Date.now() - 14 * DAY_MS - since.getTime()) < 5000);
    assert.equal(planSearch("plan my meals for this week").since, undefined);
  });
});
