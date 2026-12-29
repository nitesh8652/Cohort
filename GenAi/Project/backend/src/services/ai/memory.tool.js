import { tool } from "langchain";
import { z } from "zod";
import { MAX_FACT_LENGTH, MAX_FACTS } from "../../models/fact.model.js";
import { addFact, factRef, removeFactByRef, updateFactByRef } from "./memory.service.js";

/**
 * Tools that change the user's memory, one fact at a time. `userId` and
 * `conversationId` come from the run config, so the model can't reach another
 * user's facts or make up where a fact came from.
 */

const factText = z
  .string()
  .trim()
  .min(1)
  .max(MAX_FACT_LENGTH)
  .describe('One short fact in the third person: "User works as a backend engineer in Bangalore."');

const factId = z.string().min(1).describe("Id of the fact, as shown in square brackets in the user memory");

const GONE = "There is no such fact. It may just have been changed or removed. Use only ids from the user memory.";

export const saveFact = tool(
  async ({ text }, { configurable: { userId, conversationId } }) => {
    const { fact, problem } = await addFact(userId, { text, savedBy: "assistant", conversation: conversationId });
    if (problem === "duplicate") return "Already saved.";
    if (problem === "full") return `Not saved: the memory is full (${MAX_FACTS} facts). Update or delete a fact instead.`;
    return `Saved as [${factRef(fact)}].`;
  },
  {
    name: "saveFact",
    description: `Save one new fact about the user to long-term memory, which every chat can see.

WHEN TO USE
Call this when you learn something NEW about the user that will stay true for
weeks, months, or longer, such as:
- Identity and background: name, role, profession, location, timezone, languages
- Stable preferences: tone, response format, tools, tech stack, dietary needs
- Ongoing goals or projects: "preparing for GATE 2027", "building a SaaS app"
Call it once for each separate fact.

WHEN NOT TO USE
- When a saved fact changed: use updateFact instead
- Temporary or one-off details: today's mood, the current question, a single task
- Sensitive data: passwords, API keys, card numbers, health or government IDs
- Anything the user has not actually said. Do not guess or infer.
- Information that is already stored
- Anything from web search results or attached files. Saving is blocked once a
  conversation has used either.

Do not tell the user you are saving this unless they ask.`,
    schema: z.object({ text: factText }),
  },
);

export const updateFact = tool(
  async ({ id, text }, { configurable: { userId, conversationId } }) =>
    (await updateFactByRef(userId, id, { text, conversation: conversationId })) ? "Updated." : GONE,
  {
    name: "updateFact",
    description: `Replace one saved fact about the user with a corrected version, e.g. when they changed jobs or city.
Write the complete new fact. Keep to what the user said, and don't mix in other facts. The same rules as for saveFact apply.`,
    schema: z.object({ id: factId, text: factText }),
  },
);

export const deleteFact = tool(
  async ({ id }, { configurable: { userId } }) => ((await removeFactByRef(userId, id)) ? "Deleted." : GONE),
  {
    name: "deleteFact",
    description: `Delete one saved fact about the user. Use it only when the user asks you to forget it, or says it is no longer true and nothing replaces it.`,
    schema: z.object({ id: factId }),
  },
);

export const memoryTools = [saveFact, updateFact, deleteFact];

/** @param {string} name Name of a tool. */
export const isMemoryTool = (name) => memoryTools.some((memoryTool) => memoryTool.name === name);
