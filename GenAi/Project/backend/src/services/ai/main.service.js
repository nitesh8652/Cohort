import { ChatOpenAI } from "@langchain/openai";
import { env } from "../../config/env.js";

/** Longest reply. Keeps the last one of the day from going far over the user's limit. */
const MAX_REPLY_TOKENS = 3000;

const createOpenAiModel = () =>
  new ChatOpenAI({ model: "gpt-5.4-mini-2026-03-17", apiKey: env.OPEN_AI_API_KEY, maxTokens: MAX_REPLY_TOKENS });

/** Cohere's API accepts OpenAI's format. */
const createCohereModel = () =>
  new ChatOpenAI({
    model: "command-a-plus-05-2026",
    apiKey: env.COHERE_KEY,
    // All users share a small number of calls, so don't spend them on trying again and again.
    maxRetries: 1,
    configuration: { baseURL: "https://api.cohere.ai/compatibility/v1" },
  });

/**
 * Models the user can choose from to write the replies. The first is used
 * when none is chosen. OpenAI is offered only when its key is set.
 * `limit` is what each user may use per day.
 * @type {{ id: string, name: string, model: ChatOpenAI, limit: { unit: "tokens" | "messages", amount: number } }[]}
 */
export const chatModels = [
  ...(env.OPEN_AI_API_KEY
    ? [{ id: "openai", name: "GPT-5.4 mini", model: createOpenAiModel(), limit: { unit: "tokens", amount: env.GPT_DAILY_TOKENS } }]
    : []),
  { id: "cohere", name: "Command A+", model: createCohereModel(), limit: { unit: "messages", amount: env.COMMAND_DAILY_MESSAGES } },
];
