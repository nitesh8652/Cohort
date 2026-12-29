import { createMiddleware, ToolMessage } from "langchain";
import { calculator } from "./calculator.tool.js";
import { readDocumentPages, searchDocuments } from "./document.tool.js";
import { isMemoryTool } from "./memory.tool.js";
import { webSearchSchema } from "./webSearch.tool.js";

/** Tools that send nothing to the web. */
const LOCAL_TOOLS = new Set([calculator.name, searchDocuments.name, readDocumentPages.name]);

/**
 * Ask the user before a web call in a chat that has, or had, files. There the
 * model holds private data (memory and files) together with text that others
 * may have written to trick it, and a search text is a way out for that data.
 * Enforced in code, as the model itself may have been tricked. New tools count
 * as web tools by default, and are refused unless they are a plain search.
 */
export const webGuard = createMiddleware({
  name: "WebGuard",
  wrapToolCall: async (request, handler) => {
    const { toolCall, runtime } = request;
    const { hasFiles, askForSearch } = runtime.configurable ?? {};
    if (LOCAL_TOOLS.has(toolCall.name) || isMemoryTool(toolCall.name) || hasFiles === false) return handler(request);

    // Show exactly what would be sent.
    const { data, success } = webSearchSchema.strict().safeParse(toolCall.args);
    if (success && askForSearch && (await askForSearch(data.query))) return handler(request);

    return new ToolMessage({
      content: success
        ? "The user did not allow this web search. Don't try again. Answer without it, and say that you did not search the web if that matters."
        : "Not searched: give only a query of at most 400 characters.",
      tool_call_id: toolCall.id,
      name: toolCall.name,
      status: "error",
    });
  },
});
