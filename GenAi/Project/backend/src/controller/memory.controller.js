import { findConversationTitles } from "../DAO/conversation.dao.js";
import { deleteFact, listRemovedFacts, overwriteFact, restoreFact } from "../DAO/fact.dao.js";
import { MAX_FACTS } from "../models/fact.model.js";
import { addFact, getFacts } from "../services/ai/memory.service.js";
import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";

const notFound = () => new AppError(404, "Fact not found");
const full = () => new AppError(409, `Your memory is full (${MAX_FACTS} facts). Delete one first.`);

/**
 * `GET /memory` — the user's facts, newest first, and those the model removed.
 * `chat` is `null` when a fact came from no chat, or from one that was deleted.
 */
export async function getMemory(req, res) {
  const facts = await getFacts(req.user.id);
  const removed = await listRemovedFacts(req.user.id);
  const ids = [...facts, ...removed].flatMap(({ conversation, history }) => [conversation, ...history.map((old) => old.conversation)]);
  const titles = await findConversationTitles([...new Set(ids.filter(Boolean).map(String))], req.user.id);

  const toVersion = ({ text, savedAt, savedBy, conversation }) => ({
    text,
    savedAt,
    savedBy,
    chat: titles.has(String(conversation)) ? { id: String(conversation), title: titles.get(String(conversation)) } : null,
  });
  const toResponse = (fact) => ({ id: String(fact._id), ...toVersion(fact), history: fact.history.map(toVersion), removedAt: fact.removedAt });

  return sendSuccess(res, 200, "Memory fetched", {
    facts: facts.sort((a, b) => b.savedAt - a.savedAt).map(toResponse),
    removed: removed.map(toResponse),
  });
}

/** `POST /memory` — add a fact. */
export async function createFact(req, res) {
  const { fact, problem } = await addFact(req.user.id, { text: req.body.text, savedBy: "user" });
  if (problem === "duplicate") throw new AppError(409, "This is already in your memory");
  if (problem === "full") throw full();
  return sendSuccess(res, 201, "Fact added", { id: String(fact._id) });
}

/** `PATCH /memory/:factId` — change a fact. Its earlier versions are deleted. */
export async function editFact(req, res) {
  const version = { text: req.body.text, savedAt: new Date(), savedBy: "user", conversation: null };
  if (!(await overwriteFact(req.params.factId, req.user.id, version))) throw notFound();
  return sendSuccess(res, 200, "Fact changed");
}

/** `DELETE /memory/:factId` — delete a fact for good, also one the model removed. */
export async function eraseFact(req, res) {
  if (!(await deleteFact(req.params.factId, req.user.id))) throw notFound();
  return sendSuccess(res, 200, "Fact deleted");
}

/** `POST /memory/:factId/restore` — bring back a fact the model removed. */
export async function undoRemoval(req, res) {
  if ((await getFacts(req.user.id)).length >= MAX_FACTS) throw full();
  if (!(await restoreFact(req.params.factId, req.user.id))) throw notFound();
  return sendSuccess(res, 200, "Fact restored");
}
