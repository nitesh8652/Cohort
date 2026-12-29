import "dotenv/config";
import path from "node:path";

/**
 * @typedef {"development" | "production" | "test"} NodeEnv
 */

/**
 * @typedef {Object} EnvConfig
 * @property {number} PORT                 Port the HTTP server listens on.
 * @property {NodeEnv} NODE_ENV            Runtime environment.
 * @property {number} TRUST_PROXY_HOPS     Reverse proxies in front of the server; 0 when there are none.
 * @property {string} UPLOAD_DIR           Folder for uploaded documents; `backend/uploads` by default.
 * @property {string} MONGODB_URI          MongoDB connection string.
 * @property {string} [OPEN_AI_API_KEY]    Writes the replies with OpenAI; without it Cohere does.
 * @property {number} GPT_DAILY_TOKENS     Tokens of visible text each user gets per day with OpenAI's model.
 * @property {number} COMMAND_DAILY_MESSAGES Messages each user gets per day with Cohere's model.
 * @property {string} ACCESS_TOKEN_SECRET  Secret used to sign access tokens.
 * @property {string} REFRESH_TOKEN_SECRET Secret used to sign refresh tokens.
 */

const REQUIRED_KEYS = ["MONGODB_URI", "ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET", "TAVILY_KEY", "COHERE_KEY"];
const NODE_ENVS = ["development", "production", "test"];

const missing = REQUIRED_KEYS.filter((key) => !process.env[key]?.trim());
if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
}

// Tavily lists its tools even with a bad key and only fails on search, so check here.
if (!process.env.TAVILY_KEY?.trim().startsWith("tvly-")) {
  throw new Error("TAVILY_KEY must be the API key itself (tvly-...), not the MCP URL");
}

const nodeEnv = process.env.NODE_ENV?.trim() || "development";
if (!NODE_ENVS.includes(nodeEnv)) {
  throw new Error(`NODE_ENV must be one of: ${NODE_ENVS.join(", ")}`);
}

const port = Number(process.env.PORT ?? 5000);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error("TRUST_PROXY_HOPS must be a whole number, 0 or more");
}

/** A daily limit, or its default when not set. */
function readLimit(key, fallback) {
  const value = Number(process.env[key]?.trim() || fallback);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${key} must be a whole number, 1 or more`);
  return value;
}

if (process.env.ACCESS_TOKEN_SECRET === process.env.REFRESH_TOKEN_SECRET) {
  throw new Error("ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must be different");
}

/**
 * Validated, immutable runtime configuration.
 * @type {Readonly<EnvConfig>}
 */
export const env = Object.freeze({
  PORT: port,
  NODE_ENV: /** @type {NodeEnv} */ (nodeEnv),
  TRUST_PROXY_HOPS: trustProxyHops,
  UPLOAD_DIR: path.resolve(process.env.UPLOAD_DIR?.trim() || path.join(import.meta.dirname, "../../uploads")),
  MONGODB_URI: /** @type {string} */ (process.env.MONGODB_URI),
  ACCESS_TOKEN_SECRET: /** @type {string} */ (process.env.ACCESS_TOKEN_SECRET),
  REFRESH_TOKEN_SECRET: /** @type {string} */ (process.env.REFRESH_TOKEN_SECRET),
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  OPEN_AI_API_KEY: process.env.OPEN_AI_API_KEY?.trim() || undefined,
  GPT_DAILY_TOKENS: readLimit("GPT_DAILY_TOKENS", 10_000),
  COMMAND_DAILY_MESSAGES: readLimit("COMMAND_DAILY_MESSAGES", 7),
  TAVILY_KEY: process.env.TAVILY_KEY,
  COHERE_KEY: process.env.COHERE_KEY,
});
