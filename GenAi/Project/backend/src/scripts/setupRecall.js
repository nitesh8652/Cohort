/**
 * One-time setup for recall across chats: creates the Atlas vector index, then
 * embeds messages that have no vector yet. Safe to run again.
 *
 *   npm run setup:recall
 */
import { connectDB, disconnectDB } from "../config/db.js";
import { getUnembeddedMessages } from "../DAO/message.dao.js";
import { ConversationModel } from "../models/conversation.model.js";
import { MESSAGE_VECTOR_INDEX, MessageModel } from "../models/message.model.js";
import { embedMessages } from "../services/ai/recall.service.js";

async function createIndex() {
  await MessageModel.createCollection();
  const existing = await MessageModel.listSearchIndexes();
  if (existing.some(({ name }) => name === MESSAGE_VECTOR_INDEX.name)) {
    console.log("Vector index already exists.");
    return;
  }
  await MessageModel.createSearchIndex(MESSAGE_VECTOR_INDEX);
  console.log("Vector index created. Atlas may take a few minutes to build it.");
}

async function embedOldMessages() {
  let count = 0;
  for await (const conversation of ConversationModel.find().cursor()) {
    count += await embedMessages(await getUnembeddedMessages(conversation._id), conversation);
  }
  console.log(`Embedded ${count} messages.`);
}

try {
  await connectDB();
  await createIndex();
  await embedOldMessages();
} catch (error) {
  console.error("Recall setup failed:", error?.message ?? error);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
