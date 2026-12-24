import { createMiddleware, ToolMessage } from "langchain";
import { hasUsedWebSearch, markWebSearchUsed } from "../../DAO/conversation.dao.js";
import { calculator } from "./calculator.tool.js";
import { setUserContext } from "./memory.tool.js";

const isMemoryTool = (name) => name === setUserContext.name;

/** Tools that only return what they compute, so they can't bring in web content. */
const TRUSTED_TOOLS = new Set([calculator.name]);

/** A tool result telling the model the call was refused or failed. */
const refuse = (toolCall, content) =>
  new ToolMessage({ content, tool_call_id: toolCall.id, name: toolCall.name, status: "error" });

/** Whether any tool that may bring in web content was called in this run. */
const calledUntrustedTool = (messages) =>
  messages.some((message) => message.tool_calls?.some((call) => !isMemoryTool(call.name) && !TRUSTED_TOOLS.has(call.name)));

/**
 * Run the tool. A failed tool is reported to the model instead of ending the
 * reply; LangChain only does this itself when no tool middleware is installed.
 */
async function runTool(request, handler) {
  try {
    return await handler(request);
  } catch (error) {
    if (request.runtime.signal?.aborted) throw error; // the user pressed Stop
    console.error(`[tool] ${request.toolCall.name} failed:`, error?.message ?? error);
    return refuse(request.toolCall, `The tool failed: ${error?.message ?? error}`);
  }
}

/**
 * Keep web content out of the user's long-term memory. A web page can contain
 * text written to trick the model into saving something (prompt injection), so
 * this is enforced here in code rather than asked of the model.
 *
 * Once a conversation uses any tool other than the memory and trusted ones, it can never save
 * memory again: later messages still see earlier replies, which may repeat what
 * the page said. New tools are treated as untrusted by default.
 */
export const memoryGuard = createMiddleware({
  name: "MemoryGuard",
  wrapToolCall: async (request, handler) => {
    const { toolCall, state, runtime } = request;
    const conversationId = runtime.configurable?.conversationId;

    if (TRUSTED_TOOLS.has(toolCall.name)) return runTool(request, handler);

    if (!isMemoryTool(toolCall.name)) {
      // Mark first: if that fails, the web content must not come in unmarked.
      try {
        await markWebSearchUsed(conversationId);
      } catch (error) {
        console.error("[memory] could not mark the conversation, tool skipped:", error?.message ?? error);
        return refuse(toolCall, "This tool is unavailable right now. Answer without it.");
      }
      return runTool(request, handler);
    }

    let blocked = true;
    try {
      blocked = calledUntrustedTool(state.messages) || (await hasUsedWebSearch(conversationId));
    } catch (error) {
      console.error("[memory] could not check the conversation, save blocked:", error?.message ?? error);
    }
    if (!blocked) return runTool(request, handler);

    return refuse(
      toolCall,
      "Not saved. Memory is locked in this conversation because it used web search. Do not try again. " +
        "If the user asked you to remember something, tell them it was not saved and that they can ask again in a new chat.",
    );
  },
});
