import { calculator } from "./calculator.tool.js";
import { readDocumentPages, searchDocuments } from "./document.tool.js";
import { isMemoryTool } from "./memory.tool.js";

function parseArgs(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null; // still arriving
  }
}

/** What to tell the user while a tool runs, or `null` to say nothing. */
function describeCall({ name, args }, documents) {
  const files = documents.length === 1 ? documents[0].fileName : "your files";

  if (isMemoryTool(name)) return null; // memory is saved quietly

  switch (name) {
    case calculator.name:
      return "Calculating…";
    case searchDocuments.name:
      return `Searching ${files}…`;
    case readDocumentPages.name: {
      const { file, from, to } = parseArgs(args) ?? {};
      const document = documents[String(file ?? "").trim().toUpperCase().charCodeAt(0) - 65];
      if (!document) return `Reading ${files}…`;
      const unit = document.unit ?? "page";
      const last = Math.min(to, document.pageCount);
      if (!(from <= last)) return `Reading ${document.fileName}…`;
      return `Reading ${document.fileName}, ${from === last ? `${unit} ${from}` : `${unit}s ${from}–${last}`}…`;
    }
    default:
      return "Searching the web…"; // the only other tools are Tavily's
  }
}

/**
 * Follow the tools of one reply through the agent's message stream. A call
 * arrives in pieces (its name first, then its arguments) and ends with a tool message.
 * @param {{ fileName: string, unit?: string, pageCount: number }[]} documents Files of the chat, in the order the model knows them.
 * @returns {(chunk: import("langchain").BaseMessage) => string | null | undefined}
 *          Gives the new status, `null` when no tool is running any more, or `undefined` if it did not change.
 */
export function trackToolStatus(documents) {
  const running = new Map();
  let current = null;

  return (chunk) => {
    if (chunk.getType() === "tool") {
      for (const [key, call] of running) if (call.id === chunk.tool_call_id) running.delete(key);
    } else {
      for (const { index, id, name, args } of chunk.tool_call_chunks ?? []) {
        const key = `${chunk.id} ${index ?? id}`;
        const call = running.get(key) ?? { id: undefined, name: "", args: "" };
        running.set(key, { id: call.id ?? id, name: call.name || name || "", args: call.args + (args ?? "") });
      }
    }

    const labels = [...running.values()].filter(({ name }) => name).map((call) => describeCall(call, documents));
    const next = labels.findLast(Boolean) ?? null;
    if (next === current) return undefined;
    current = next;
    return next;
  };
}
