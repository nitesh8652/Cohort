import { env } from "../config/env.js";

/** Well under Render's 15 minutes without requests, after which a free service sleeps. */
export const KEEP_ALIVE_INTERVAL_MS = 2 * 60 * 1000;

const TIMEOUT_MS = 10 * 1000;

/**
 * Request the server's own health route now and then, so a free Render service
 * never goes to sleep. It must use the public address: Render counts only
 * requests that come in through its proxy, not ones to localhost.
 * @param {{ baseUrl?: string }} [options] Defaults to `KEEP_ALIVE_URL`, else Render's `RENDER_EXTERNAL_URL`.
 * @returns {() => void} Stops it. Does nothing without an address, as when running locally.
 */
export function startKeepAlive({ baseUrl = env.KEEP_ALIVE_URL } = {}) {
  if (!baseUrl) return () => {};

  const url = new URL("/api/v1/health", baseUrl).href;
  const ping = async () => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) console.error(`[keep-alive] ${url} answered ${response.status}`);
    } catch (error) {
      console.error(`[keep-alive] ${url} failed:`, error?.message ?? error);
    }
  };

  const timer = setInterval(ping, KEEP_ALIVE_INTERVAL_MS);
  timer.unref(); // never keeps the process running on its own
  console.log(`Keep-alive: requesting ${url} every ${KEEP_ALIVE_INTERVAL_MS / 60000} minutes`);
  return () => clearInterval(timer);
}
