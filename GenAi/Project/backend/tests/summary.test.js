import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { chatModel, summarizer } from "./helpers/ai.js";
import { addConversation, addUser, db, newId } from "./helpers/db.js";
import { startApp } from "./helpers/server.js";

const { updateSummary } = await import("../src/services/ai/summary.service.js");
const { recallFromOtherChats } = await import("../src/services/ai/recall.service.js");
const { signIn, send } = await startApp();

function addMessages(chat, count) {
  for (let i = 0; i < count; i++) {
    const n = db.messages.filter((m) => String(m.conversation) === chat.id).length + 1;
    db.messages.push({ _id: newId(), createdAt: new Date(), conversation: chat._id, role: "user", content: `message ${n}` });
  }
}
function chatWith(count, fields) {
  const chat = addConversation(addUser(), fields);
  addMessages(chat, count);
  return chat;
}
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `message ${from + i}`);

/** What the summary model was given, call by call. */
let inputs;
/** Name summaries after what they cover, e.g. "1-10" or "merged(1-10, 11-20)". */
const describeInput = ({ messages, summaries }) => {
  if (summaries) return `merged(${summaries.join(", ")})`;
  const numbers = messages.map((m) => m.content.split(" ")[1]);
  return `${numbers[0]}-${numbers.at(-1)}`;
};

beforeEach(() => {
  inputs = [];
  summarizer.reply = async ([, { content }]) => {
    inputs.push(JSON.parse(content));
    return { summary: describeInput(inputs.at(-1)) };
  };
});

describe("chat summaries", () => {
  it("wait until a full block has moved past the latest 10 messages", async () => {
    const chat = chatWith(19);
    await updateSummary(chat);
    assert.equal(inputs.length, 0);

    addMessages(chat, 1);
    await updateSummary(chat);
    assert.deepEqual(inputs[0].messages.map((m) => m.content), range(1, 10));
    assert.deepEqual([...chat.summaries], ["1-10"]);
    assert.equal(chat.summarizedCount, 10);
  });

  it("are written once, from their own messages only", async () => {
    const chat = chatWith(20);
    await updateSummary(chat);
    addMessages(chat, 10);
    await updateSummary(chat);
    assert.deepEqual(Object.keys(inputs[1]), ["messages"]);
    assert.deepEqual([...chat.summaries], ["1-10", "11-20"]);
  });

  it("merge only the oldest four when there are six", async () => {
    const chat = chatWith(10);
    for (let i = 0; i < 6; i++) {
      addMessages(chat, 10);
      await updateSummary(chat);
    }
    assert.deepEqual([...chat.summaries], ["merged(1-10, 11-20, 21-30, 31-40)", "41-50", "51-60"]);
    assert.equal(chat.summarizedCount, 60);
    assert.equal(inputs.length, 7);
  });

  it("keep the new one when merging fails, and merge later", async (t) => {
    t.mock.method(console, "error", () => {});
    const chat = chatWith(20, { summaries: ["a", "b", "c", "d", "e"] });
    const working = summarizer.reply;
    summarizer.reply = async (messages) => {
      if (JSON.parse(messages[1].content).summaries) throw new Error("model down");
      return working(messages);
    };
    await updateSummary(chat);
    assert.deepEqual([...chat.summaries], ["a", "b", "c", "d", "e", "1-10"]);

    summarizer.reply = working;
    addMessages(chat, 10);
    await updateSummary(chat);
    assert.deepEqual([...chat.summaries], ["merged(a, b, c, d)", "e", "1-10", "11-20"]);
  });

  it("lose no messages when the model fails", async (t) => {
    t.mock.method(console, "error", () => {});
    summarizer.reply = async () => ({ summary: " " });
    const chat = chatWith(20);
    await updateSummary(chat);
    assert.deepEqual([...chat.summaries], []);
    assert.equal(chat.summarizedCount, 0);
  });

  it("are not doubled by two replies finishing together", async () => {
    const chat = chatWith(20);
    await Promise.all([updateSummary(chat), updateSummary(chat)]);
    assert.deepEqual([...chat.summaries], ["1-10"]);
    assert.equal(chat.summarizedCount, 10);
  });

  it("keep the single summary of older chats as the first one", async () => {
    const chat = chatWith(24, { summary: "old", summaries: undefined, summarizedCount: 4 });
    await updateSummary(chat);
    assert.deepEqual([...chat.summaries], ["old", "5-14"]);
    assert.equal(chat.summary, "");
  });

  it("reach the chat model with every message they don't cover", async () => {
    const { user, token } = signIn();
    const chat = addConversation(user, { summary: "OLD", summaries: ["NEW"], summarizedCount: 10 });
    addMessages(chat, 25);
    chatModel.requests = [];
    chatModel.turns = [{ text: ["Done."] }];
    await send(token, chat, "The new question");
    const [summary, ...rest] = chatModel.requests[0].messages.filter((m) => m.role === "user").map((m) => m.content);
    assert.match(summary, /OLD\n\nNEW$/);
    assert.deepEqual(rest, [...range(11, 25), "The new question"]);
  });

  it("are recalled in other chats, except where web content may have entered", async () => {
    const user = addUser();
    addConversation(user, { summaries: ["SAFE-1", "SAFE-2"] });
    addConversation(user, { summaries: ["FROM-WEB"], usedWebSearch: true });
    const recalled = await recallFromOtherChats(user.id, String(newId()), "What did we discuss?");
    assert.match(recalled, /SAFE-1.*SAFE-2/);
    assert.doesNotMatch(recalled, /FROM-WEB/);
  });
});
