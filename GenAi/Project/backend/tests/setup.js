/**
 * Loaded before every test file. Sets fake settings, which win over `.env`, so
 * tests never touch the real database or spend real API credits.
 */
import mongoose from "mongoose";

Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "5000",
  TRUST_PROXY_HOPS: "1", // lets each test pick its own IP address
  MONGODB_URI: "mongodb://127.0.0.1:1/test",
  ACCESS_TOKEN_SECRET: "test-access-secret",
  REFRESH_TOKEN_SECRET: "test-refresh-secret",
  GROQ_API_KEY: "test-groq-key",
  TAVILY_KEY: "tvly-test",
  COHERE_KEY: "test-cohere-key",
  OPEN_AI_API_KEY: "test-cohere-key",
  GPT_DAILY_MESSAGES: "10",
  COMMAND_DAILY_TOKENS: "10000",
  LANGSMITH_TRACING: "false",
  LANGCHAIN_TRACING_V2: "false",
});

// A query that a test forgot to fake fails quickly instead of waiting for a connection.
mongoose.set("bufferTimeoutMS", 200);

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== "127.0.0.1") throw new Error(`Tests must not use the network: ${url.origin}`);
  return realFetch(input, init);
};
