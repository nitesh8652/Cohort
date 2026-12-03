import mongoose from "mongoose";
import { env } from "./env.js";

/**
 * Open the Mongoose connection to MongoDB.
 * @returns {Promise<typeof mongoose>} The connected Mongoose instance.
 * @throws {Error} When MongoDB cannot be reached.
 */
export async function connectDB() {
  const connection = await mongoose.connect(env.MONGODB_URI);
  console.log(`MongoDB connected: ${connection.connection.host}/${connection.connection.name}`);
  return connection;
}

/**
 * Close the Mongoose connection.
 * @returns {Promise<void>}
 */
export async function disconnectDB() {
  await mongoose.disconnect();
}
