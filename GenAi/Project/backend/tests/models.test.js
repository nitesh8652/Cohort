import assert from "node:assert/strict";
import { it } from "node:test";
import { chatModel } from "./helpers/ai.js";
import { startApp } from "./helpers/server.js";

const { request, signIn } = await startApp();

it("lets the user choose the model that writes the reply", async () => {
  const { token } = signIn();
  const { data } = await (await request("GET", "/conversation/models", { token })).json();
  assert.deepEqual(data.models, [
    { id: "openai", name: "GPT-5.4 mini", usage: { unit: "messages", limit: 10, used: 0 } },
    { id: "cohere", name: "Command A+", usage: { unit: "tokens", limit: 10_000, used: 0 } },
  ]);

  chatModel.turns = [1, 2, 3].map(() => ({ text: ["Hello."] }));
  for (const model of [undefined, "openai", "cohere"]) {
    const response = await request("POST", "/conversation", { token, body: { content: "Hi", model } });
    assert.equal(response.status, 200);
    await response.text();
  }
  assert.deepEqual(
    chatModel.requests.map((r) => r.model),
    ["gpt-5.4-mini-2026-03-17", "gpt-5.4-mini-2026-03-17", "command-a-plus-05-2026"],
  );
  for (const model of ["other", ["cohere"], 1]) {
    assert.equal((await request("POST", "/conversation", { token, body: { content: "Hi", model } })).status, 422, String(model));
  }
});
