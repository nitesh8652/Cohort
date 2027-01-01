import { addUsage, findUsage } from "../../DAO/usage.dao.js";
import { AppError } from "../../utils/AppError.js";
import { countTokens } from "../document/chunk.service.js";
import { chatModels } from "./main.service.js";

/**
 * Daily limits for each user and model. Tokens are those of the text the user
 * can see: their message and the reply. Instructions, history and file text
 * are sent to the model too, but would make the limit impossible to understand.
 * With a limit in messages, the question and its reply each count as one.
 *
 * @typedef {(typeof chatModels)[number]} ChatModel
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days start at midnight in India, which has no summer time. */
const TIME_ZONE_MS = 5.5 * 60 * 60 * 1000;

const KEEP_DAYS = 7;

/** Tells the client to offer another model. */
export const MODEL_LIMIT = "MODEL_LIMIT";

function today() {
  const start = Math.floor((Date.now() + TIME_ZONE_MS) / DAY_MS) * DAY_MS;
  return { day: new Date(start).toISOString().slice(0, 10), resetsAt: new Date(start - TIME_ZONE_MS + DAY_MS) };
}

/**
 * Count a message before the model answers it.
 * @param {string} userId
 * @param {ChatModel} chatModel
 * @param {string} content
 * @returns {Promise<{ addReply: (text: string) => Promise<void>, refund: () => Promise<void> }>}
 *          `addReply` counts the reply, and `refund` gives everything back if there was none.
 * @throws {AppError} 429 when the user's limit for today is used up.
 */
export async function reserveUsage(userId, { id, name, limit }, content) {
  const { day, resetsAt } = today();
  const key = { user: userId, model: id, day };
  const expiresAt = new Date(resetsAt.getTime() + KEEP_DAYS * DAY_MS);
  // A question and its reply are both counted now, so the last reply always fits.
  const amount = limit.unit === "messages" ? 2 : countTokens(content);

  const used = await addUsage(key, amount, expiresAt);
  if (used - amount >= limit.amount) {
    await addUsage(key, -amount, expiresAt);
    throw new AppError(429, `You have used up today's limit for ${name}.`, [], MODEL_LIMIT);
  }

  return {
    addReply: async (text) => {
      if (limit.unit === "tokens" && text) await addUsage(key, countTokens(text), expiresAt);
    },
    refund: async () => void (await addUsage(key, -amount, expiresAt)),
  };
}

/**
 * @param {string} userId
 * @returns {Promise<{ resetsAt: Date, usage: Record<string, { unit: "tokens" | "messages", limit: number, used: number }> }>} By model id.
 */
export async function getUsage(userId) {
  const { day, resetsAt } = today();
  const records = await findUsage(userId, day);
  const usage = chatModels.map(({ id, limit }) => [
    id,
    { unit: limit.unit, limit: limit.amount, used: records.find(({ model }) => model === id)?.used ?? 0 },
  ]);
  return { resetsAt, usage: Object.fromEntries(usage) };
}

/** Whether the model's own service refused, as too much was asked of it by all users together. */
export const isProviderLimit = (error) => error?.status === 429 || error?.lc_error_code === "MODEL_RATE_LIMIT";

export const providerLimitMessage = (name) => `${name} has reached its limit for all users right now.`;
