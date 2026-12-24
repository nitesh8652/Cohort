import mongoose from "mongoose";
import Context from "../../src/models/context.model.js";
import { ConversationModel } from "../../src/models/conversation.model.js";
import { MessageModel } from "../../src/models/message.model.js";
import { UserModel } from "../../src/models/user.model.js";

/** In-memory stand-in for the MongoDB calls the app makes. */
export const db = { users: [], conversations: [], messages: [], contexts: new Map(), searches: [], embedded: [] };

/** Set to make saving an assistant message slow or fail. */
export const faults = { saveReplyDelayMs: 0, saveReplyError: null };

export const newId = () => new mongoose.Types.ObjectId();
const same = (a, b) => String(a) === String(b);

/** Mimics a Mongoose query: chainable, and runs when awaited. */
function query(run) {
  const result = { exec: async () => run(), then: (resolve, reject) => result.exec().then(resolve, reject) };
  for (const name of ["select", "sort", "limit", "lean", "option"]) result[name] = () => result;
  result.skip = (count) => query(() => run().slice(count));
  return result;
}

ConversationModel.findOne = ({ _id, user }) =>
  query(() => db.conversations.find((c) => same(c._id, _id) && same(c.user, user)) ?? null);
// A copy, as from a real database: later updates must not show up in it.
ConversationModel.findById = (id) =>
  query(() => db.conversations.find((c) => same(c._id, id))?.toObject() ?? null);
ConversationModel.find = ({ user, _id }) =>
  query(() => db.conversations.filter((c) => same(c.user, user) && !same(c._id, _id?.$ne)));
ConversationModel.updateOne = ({ _id, summarizedCount: count }, update) =>
  query(() => {
    const matches = (c) => count === undefined || (count.$in ?? [count]).includes(c.summarizedCount);
    const found = db.conversations.find((c) => same(c._id, _id) && matches(c));
    found?.set(update);
    return { matchedCount: found ? 1 : 0 };
  });

MessageModel.create = async (input) => {
  if (input.role === "assistant") {
    await new Promise((resolve) => setTimeout(resolve, faults.saveReplyDelayMs));
    if (faults.saveReplyError) throw faults.saveReplyError;
  }
  const message = { _id: newId(), createdAt: new Date(), ...input };
  db.messages.push(message);
  return message;
};
MessageModel.find = ({ conversation }) => query(() => db.messages.filter((m) => same(m.conversation, conversation)));
MessageModel.aggregate = (pipeline) =>
  query(() => {
    db.searches.push(pipeline[0].$vectorSearch);
    return [];
  });
MessageModel.bulkWrite = async (operations) => {
  db.embedded.push(...operations.map(({ updateOne }) => String(updateOne.filter._id)));
};

Context.findOne = async ({ user }) => (db.contexts.has(String(user)) ? { context: db.contexts.get(String(user)) } : null);
Context.findOneAndUpdate = async ({ user }, { context }) => {
  db.contexts.set(String(user), context);
  return { context };
};

UserModel.findById = (id) => query(() => db.users.find((u) => same(u._id, id)) ?? null);
UserModel.findOne = ({ email }) => query(() => db.users.find((u) => u.email === email) ?? null);
UserModel.findByIdAndUpdate = (id, update) =>
  query(() => {
    const user = db.users.find((u) => same(u._id, id));
    user?.set(update);
    return user ?? null;
  });
// Only the driver call is faked, so validation and password hashing still run.
UserModel.collection.insertOne = async (doc) => {
  db.users.push(UserModel.hydrate(doc));
  return { acknowledged: true, insertedId: doc._id };
};

export function addUser(fields = {}) {
  const _id = newId();
  const user = UserModel.hydrate({ _id, name: "Test", email: `${_id}@example.com`, ...fields });
  db.users.push(user);
  return user;
}

export function addConversation(user, fields = {}) {
  const stored = {
    _id: newId(), user: user._id, title: "Chat", usedWebSearch: false, summary: "", summaries: [], summarizedCount: 0, lastUpdated: new Date(), ...fields,
  };
  // A field given as undefined is missing from the database, as in old documents.
  for (const key of Object.keys(stored)) if (stored[key] === undefined) delete stored[key];
  const conversation = ConversationModel.hydrate(stored);
  db.conversations.push(conversation);
  return conversation;
}

export const messagesOf = (conversation) =>
  db.messages.filter((m) => same(m.conversation, conversation._id)).map(({ role, content }) => ({ role, content }));
