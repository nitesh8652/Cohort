/**
 * Setup for search: creates the Atlas indexes for messages and document chunks,
 * then embeds messages that have no vector yet. Safe to run again, and needed
 * once more when an index is added.
 *
 *   npm run setup:recall
 */
import { connectDB, disconnectDB } from "../config/db.js";
import { getUnembeddedMessages } from "../DAO/message.dao.js";
import { ConversationModel } from "../models/conversation.model.js";
import { DOCUMENT_CHUNK_TEXT_INDEX, DOCUMENT_CHUNK_VECTOR_INDEX, DocumentChunkModel } from "../models/documentChunk.model.js";
import { MESSAGE_VECTOR_INDEX, MessageModel } from "../models/message.model.js";
import { embedMessages } from "../services/ai/recall.service.js";

async function createIndex(model, index) {
  await model.createCollection();
  const existing = await model.listSearchIndexes();
  if (existing.some(({ name }) => name === index.name)) {
    console.log(`Search index ${index.name} already exists.`);
    return;
  }
  await model.createSearchIndex(index);
  console.log(`Search index ${index.name} created. Atlas may take a few minutes to build it.`);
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
  await createIndex(MessageModel, MESSAGE_VECTOR_INDEX);
  await createIndex(DocumentChunkModel, DOCUMENT_CHUNK_VECTOR_INDEX);
  await createIndex(DocumentChunkModel, DOCUMENT_CHUNK_TEXT_INDEX);
  await embedOldMessages();
} catch (error) {
  console.error("Recall setup failed:", error?.message ?? error);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
