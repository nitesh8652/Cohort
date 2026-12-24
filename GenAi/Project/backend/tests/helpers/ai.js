import { CohereEmbeddings } from "@langchain/cohere";
import { ChatGroq } from "@langchain/groq";
import { MCPAdapter } from "@langchain/mcp-adapters";
import { tool } from "langchain";
import { z } from "zod";

/** Stand-in for Tavily. `status` is "up", "down" or "hanging". */
export const tavily = { status: "up", page: "A web page." };

const webSearch = tool(async () => tavily.page, {
  name: "tavily_search",
  description: "Search the web",
  schema: z.object({ query: z.string() }),
});

MCPAdapter.prototype.listTools = async () => {
  if (tavily.status === "down") throw new Error("Tavily is down");
  if (tavily.status === "hanging") return new Promise(() => {});
  return [webSearch];
};

CohereEmbeddings.prototype.embedQuery = async () => [1];
CohereEmbeddings.prototype.embedDocuments = async (texts) => texts.map(() => [1]);

/** Stand-in for the Groq model that writes summaries. */
export const summarizer = { reply: async () => ({ summary: "A summary." }) };
ChatGroq.prototype.withStructuredOutput = () => ({ invoke: (messages) => summarizer.reply(messages) });

/**
 * Stand-in for the chat model. Each model call takes the next turn from `turns`:
 * `{ text: [...] }`, `{ calls: [[toolName, args], ...] }`, optionally with
 * `then: "error"` or `then: "hang"` after the text. `requests` holds what the app sent.
 */
export const chatModel = { turns: [], requests: [] };

let replies = 0;
const passThrough = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith("https://api.cohere.ai/compatibility/v1/chat/completions")) return passThrough(input, init);

  chatModel.requests.push(JSON.parse(init.body));
  const turn = chatModel.turns.shift();
  if (!turn) throw new Error("The test gave the model no turn for this call");

  const id = `reply_${++replies}`; // messages with the same id would replace each other
  const encoder = new TextEncoder();
  const event = (delta, finish_reason = null) =>
    encoder.encode(
      `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created: 0, model: "m", choices: [{ index: 0, delta, finish_reason }] })}\n\n`,
    );
  const body = new ReadableStream({
    async start(controller) {
      for (const content of turn.text ?? []) controller.enqueue(event({ role: "assistant", content }));
      if (turn.calls) {
        const tool_calls = turn.calls.map(([name, args], index) => ({
          index, id: `${id}_call_${index}`, type: "function",
          function: { name, arguments: JSON.stringify(args) },
        }));
        controller.enqueue(event({ role: "assistant", content: "", tool_calls }));
      }
      if (turn.then) {
        // Let the text arrive before the stream breaks.
        if (turn.then === "error") setTimeout(() => controller.error(new Error("connection lost")), 50);
        else init.signal?.addEventListener("abort", () => controller.error(init.signal.reason));
        return;
      }
      controller.enqueue(event({}, turn.calls ? "tool_calls" : "stop"));
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
};

export const toolsOffered = (request) => (request.tools ?? []).map((t) => t.function.name);
export const toolResults = (request) => request.messages.filter((m) => m.role === "tool").map((m) => m.content);
