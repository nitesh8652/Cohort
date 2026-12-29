import { tool } from "langchain";
import { z } from "zod";

const NAME = "tavily_search";

/** Longest search text Tavily takes. */
const MAX_QUERY_LENGTH = 400;

export const webSearchSchema = z.object({
  query: z.string().trim().min(1).max(MAX_QUERY_LENGTH).describe("What to search for. Never include private details about the user or from their files."),
});

/**
 * Plain web search. Tavily's server also offers tools that open any address,
 * and search options such as which sites to look at. Hidden text in a file or
 * web page could use those to send private data to a site of its choice, so the
 * model gets only this, with nothing but a search text.
 * @param {import("@langchain/core/tools").StructuredToolInterface[]} tavilyTools All tools of Tavily's server.
 * @throws {Error} When search is not among them.
 */
export function createWebSearch(tavilyTools) {
  const search = tavilyTools.find(({ name }) => name === NAME);
  if (!search) throw new Error(`Tavily offers no ${NAME}`);
  return tool(({ query }, config) => search.invoke({ query }, { signal: config.signal }), {
    name: NAME,
    description: "Search the web for current information, news, or facts you are not sure of. Returns pages with a short extract of each.",
    schema: webSearchSchema,
  });
}
