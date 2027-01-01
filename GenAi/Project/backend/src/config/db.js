import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env.js";

/**
 * On some Windows machines Node misses the system DNS servers and falls back to
 * 127.0.0.1, where nothing answers, so `mongodb+srv://` lookups are refused.
 * Use public DNS in that case only.
 */
function fixLoopbackDns() {
  if (env.NODE_ENV !== "development") return;
  if (dns.getServers().every((server) => server === "127.0.0.1" || server === "::1")) {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }
}

/**
 * Open the Mongoose connection to MongoDB.
 * @returns {Promise<typeof mongoose>} The connected Mongoose instance.
 * @throws {Error} When MongoDB cannot be reached.
 */
export async function connectDB() {
  if (env.MONGODB_URI.startsWith("mongodb+srv://")) fixLoopbackDns();
  const connection = await mongoose.connect(env.MONGODB_URI);
  console.log(`MongoDB connected: ${connection.connection.host}/${connection.connection.name}`);
  return connection;
}

/** The database connection's state, in an object so tests can replace it. */
export const database = {
  /** @returns {boolean} Whether MongoDB is connected right now. */
  isConnected: () => mongoose.connection.readyState === mongoose.ConnectionStates.connected,
};

/**
 * Close the Mongoose connection.
 * @returns {Promise<void>}
 */
export async function disconnectDB() {
  await mongoose.disconnect();
}
