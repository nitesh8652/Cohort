import mongoose from "mongoose";
import { DocumentModel } from "../../src/models/document.model.js";
import { DocumentChunkModel } from "../../src/models/documentChunk.model.js";
import Context from "../../src/models/context.model.js";
import { FactModel } from "../../src/models/fact.model.js";
import { ConversationModel } from "../../src/models/conversation.model.js";
import { MessageModel } from "../../src/models/message.model.js";
import { UsageModel } from "../../src/models/usage.model.js";
import { UserModel } from "../../src/models/user.model.js";

/** In-memory stand-in for the MongoDB calls the app makes. */
export const db = { users: [], conversations: [], messages: [], contexts: [], facts: [], usage: [], searches: [], embedded: [], documents: [], chunks: [] };

/** Set to make saving an assistant message slow or fail. */
export const faults = { saveReplyDelayMs: 0, saveReplyError: null, usageError: null };

export const newId = () => new mongoose.Types.ObjectId();
const same = (a, b) => String(a) === String(b);
const isIn = (list, id) => list.some((other) => same(other, id));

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
  query(() => db.conversations.filter((c) => same(c.user, user) && !same(c._id, _id?.$ne) && (!_id?.$in || isIn(_id.$in, c._id))));
ConversationModel.updateOne = ({ _id, summarizedCount: count }, update) =>
  query(() => {
    const matches = (c) => count === undefined || (count.$in ?? [count]).includes(c.summarizedCount);
    const found = db.conversations.find((c) => same(c._id, _id) && matches(c));
    const { $addToSet, $set, ...fields } = update;
    found?.set({ ...fields, ...$set });
    if ($addToSet) found?.documents.addToSet(...$addToSet.documents.$each);
    return { matchedCount: found ? 1 : 0 };
  });
ConversationModel.updateMany = ({ documents }, { $pull }) =>
  query(() => db.conversations.filter((c) => c.documents.some((id) => same(id, documents))).forEach((c) => c.documents.pull($pull.documents)));
ConversationModel.exists = ({ documents, _id }) =>
  query(() => db.conversations.find((c) => !same(c._id, _id?.$ne) && c.documents.some((id) => isIn(documents.$in, id))) ?? null);
// Through the driver call, so the schema applies.
ConversationModel.collection.insertOne = async (doc) => {
  db.conversations.push(ConversationModel.hydrate(doc));
  return { acknowledged: true, insertedId: doc._id };
};
ConversationModel.findOneAndDelete = ({ _id, user }) =>
  query(() => {
    const i = db.conversations.findIndex((c) => same(c._id, _id) && same(c.user, user));
    return i < 0 ? null : db.conversations.splice(i, 1)[0];
  });
MessageModel.deleteMany = ({ conversation }) =>
  query(() => {
    db.messages = db.messages.filter((m) => !same(m.conversation, conversation));
  });

DocumentModel.findOne = ({ _id, user }) => query(() => db.documents.find((d) => same(d._id, _id) && same(d.user, user)) ?? null);
DocumentModel.find = ({ _id, user }) => query(() => db.documents.filter((d) => isIn(_id.$in, d._id) && same(d.user, user)));
DocumentModel.deleteMany = ({ _id }) =>
  query(() => {
    db.documents = db.documents.filter((d) => !isIn(_id.$in, d._id));
  });
DocumentChunkModel.find = ({ document, user, pageNumber }) =>
  query(() =>
    db.chunks.filter(
      (c) => same(c.document, document) && same(c.user, user) && c.pageNumber >= pageNumber.$gte && c.pageNumber <= pageNumber.$lte,
    ),
  );
DocumentChunkModel.deleteMany = ({ document }) =>
  query(() => {
    db.chunks = db.chunks.filter((c) => !isIn(document.$in, c.document));
  });
/** Applies the search's own filter and limit, so a missing filter shows up as a leak. */
DocumentChunkModel.aggregate = ([{ $vectorSearch: search, $search: words }, next]) =>
  query(() => {
    if (words) {
      db.searches.push(words);
      const { filter: [{ equals: owner }, { in: files }], should } = words.compound;
      // Atlas matches single words; here the whole query must be in the text.
      const text = should[0].text.query.toLowerCase();
      return db.chunks
        .filter((c) => same(c.user, owner.value) && isIn(files.value, c.document) && c.text.toLowerCase().includes(text))
        .slice(0, next.$limit);
    }
    db.searches.push(search);
    return db.chunks
      .filter((c) => same(c.user, search.filter.user) && isIn(search.filter.document.$in, c.document))
      .slice(0, search.limit);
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

/** Whether a document has the given values, where a condition may be `{ $ne: value }`. */
const matches = (filter) => (doc) =>
  Object.entries(filter).every(([key, wanted]) =>
    wanted && Object.hasOwn(wanted, "$ne") ? !same(doc[key], wanted.$ne) : same(doc[key], wanted),
  );
const updateIn = (list, filter, { $set, $push }) => {
  const found = list().find(matches(filter));
  if (found && $push) found.history = [...found.history, ...$push.history.$each].slice($push.history.$slice);
  return found && Object.assign(found, $set);
};

Context.findOneAndUpdate = (filter, update) => query(() => updateIn(() => db.contexts, filter, update) ?? null);
Context.updateOne = (filter, update) => query(() => void updateIn(() => db.contexts, filter, update));

FactModel.find = (filter) => query(() => db.facts.filter(matches(filter)));
FactModel.insertMany = async (facts) => {
  const added = facts.map((fact) => new FactModel(fact));
  for (const fact of added) await fact.validate();
  const plain = added.map((fact) => fact.toObject());
  db.facts.push(...plain);
  return plain;
};
FactModel.updateOne = (filter, update) => query(() => ({ matchedCount: updateIn(() => db.facts, filter, update) ? 1 : 0 }));
FactModel.deleteOne = (filter) =>
  query(() => {
    const i = db.facts.findIndex(matches(filter));
    if (i >= 0) db.facts.splice(i, 1);
    return { deletedCount: i < 0 ? 0 : 1 };
  });

UsageModel.find = (filter) => query(() => db.usage.filter(matches(filter)));
UsageModel.findOneAndUpdate = (key, { $inc, $setOnInsert }) =>
  query(() => {
    if (faults.usageError) throw faults.usageError;
    let found = db.usage.find(matches(key));
    if (!found) db.usage.push((found = { ...key, used: 0, ...$setOnInsert }));
    found.used += $inc.used;
    return { ...found };
  });

UserModel.findById = (id) => query(() => db.users.find((u) => same(u._id, id)) ?? null);
UserModel.findOne = ({ email }) => query(() => db.users.find((u) => u.email === email) ?? null);
UserModel.findByIdAndUpdate = (id, update) =>
  query(() => {
    const user = db.users.find((u) => same(u._id, id));
    user?.set(update);
    return user ?? null;
  });
UserModel.findOneAndUpdate = ({ _id, ...conditions }, { $inc = {} }) =>
  query(() => {
    const user = db.users.find((u) => same(u._id, _id));
    const ok = Object.entries(conditions).every(([path, { $lt }]) => user?.get(path) < $lt);
    if (!user || !ok) return null;
    for (const [path, by] of Object.entries($inc)) user.set(path, (user.get(path) ?? 0) + by);
    return user;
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

/** A processed document; `pages` holds the text of its chunks as `[pageNumber, text]`. */
export function addDocument(user, pages, fields = {}) {
  const document = {
    _id: newId(), user: user._id, fileName: "report.pdf", status: "ready", unit: "page", pageCount: 9, ...fields,
  };
  db.documents.push(document);
  pages.forEach(([pageNumber, text], chunkIndex) =>
    db.chunks.push({ _id: newId(), document: document._id, user: user._id, fileName: document.fileName, unit: document.unit, pageNumber, chunkIndex, text }),
  );
  return document;
}

export const messagesOf = (conversation) =>
  db.messages.filter((m) => same(m.conversation, conversation._id)).map(({ role, content }) => ({ role, content }));

export function addFact(user, text, fields = {}) {
  const fact = { _id: newId(), user: user._id, text, savedAt: new Date(), savedBy: "assistant", conversation: null, history: [], removedAt: null, ...fields };
  db.facts.push(fact);
  return fact;
}

export const factsOf = (user) => db.facts.filter((f) => same(f.user, user._id) && !f.removedAt).map(({ text }) => text);
