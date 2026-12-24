import assert from "node:assert/strict";
import { it } from "node:test";
import { chatModel, tavily, toolsOffered } from "./helpers/ai.js";
import { addConversation } from "./helpers/db.js";
import { startApp } from "./helpers/server.js";

// In its own file because the app connects to Tavily once, when it loads.
tavily.status = "hanging";
const { signIn, send } = await startApp();

it("stops waiting for Tavily after a few seconds", { timeout: 15_000 }, async () => {
  const { user, token } = signIn();
  chatModel.turns = [{ text: ["Done."] }];
  assert.equal((await send(token, addConversation(user))).reply, "Done.");
  assert.equal(toolsOffered(chatModel.requests[0]).includes("tavily_search"), false);
});
