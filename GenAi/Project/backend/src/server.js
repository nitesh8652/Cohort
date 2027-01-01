import app from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { startKeepAlive } from "./services/keepAlive.service.js";
import { failInterruptedDocuments } from "./services/document/ingest.service.js";

/**
 * Connect to MongoDB, then start the HTTP server.
 * @returns {Promise<void>}
 * @throws {Error} When the database connection or server start fails.
 */
async function start() {
  await connectDB();
  await failInterruptedDocuments();

  const server = app.listen(env.PORT, (error) => {
    if (error) throw error;
    console.log(`downbot API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });
  const stopKeepAlive = startKeepAlive();

  /**
   * Close the server and database connection, then exit.
   * @param {string} signal Received signal name.
   */
  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    stopKeepAlive();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
