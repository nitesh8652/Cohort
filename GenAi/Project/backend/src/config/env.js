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
 * @property {number} GPT_DAILY_MESSAGES   Messages each user gets per day with OpenAI's model; a question and its reply each count as one.
 * @property {number} COMMAND_DAILY_TOKENS Tokens of visible text each user gets per day with Cohere's model.
 * @property {string} ACCESS_TOKEN_SECRET  Secret used to sign access tokens.
 * @property {string} REFRESH_TOKEN_SECRET Secret used to sign refresh tokens.
 * @property {string} [GMAIL_USER]         Gmail address that sends verification codes.
 * @property {string} [GMAIL_APP_PASSWORD] App password of that account; without both, emails are printed instead.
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

// Public address the server requests itself at, so Render doesn't put it to sleep. Render sets RENDER_EXTERNAL_URL.
const keepAliveUrl = process.env.KEEP_ALIVE_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim() || undefined;
if (keepAliveUrl && !/^https?:\/\/[^/\s]+/i.test(keepAliveUrl)) {
  throw new Error("KEEP_ALIVE_URL must be a full http(s) address, like https://talkin-api.onrender.com");
}

// Verification emails. Without them the code is only printed, which would lock real users out.
const gmailUser = process.env.GMAIL_USER?.trim() || undefined;
const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "") || undefined; // Google shows it in groups of 4
if (nodeEnv === "production" && (!gmailUser || !gmailAppPassword)) {
  throw new Error("GMAIL_USER and GMAIL_APP_PASSWORD are needed in production, to send verification codes");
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
  GMAIL_USER: gmailUser,
  GMAIL_APP_PASSWORD: gmailAppPassword,
  KEEP_ALIVE_URL: keepAliveUrl,
  UPLOAD_DIR: path.resolve(process.env.UPLOAD_DIR?.trim() || path.join(import.meta.dirname, "../../uploads")),
  MONGODB_URI: /** @type {string} */ (process.env.MONGODB_URI),
  ACCESS_TOKEN_SECRET: /** @type {string} */ (process.env.ACCESS_TOKEN_SECRET),
  REFRESH_TOKEN_SECRET: /** @type {string} */ (process.env.REFRESH_TOKEN_SECRET),
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  OPEN_AI_API_KEY: process.env.OPEN_AI_API_KEY?.trim() || undefined,
  GPT_DAILY_MESSAGES: readLimit("GPT_DAILY_MESSAGES", 10),
  COMMAND_DAILY_TOKENS: readLimit("COMMAND_DAILY_TOKENS", 10_000),
  TAVILY_KEY: process.env.TAVILY_KEY,
  COHERE_KEY: process.env.COHERE_KEY,
});
