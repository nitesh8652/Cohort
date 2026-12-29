import {
  claimOldMemory,
  createFacts,
  listFacts,
  releaseOldMemory,
  removeFact,
  replaceFact,
} from "../../DAO/fact.dao.js";
import { MAX_FACT_LENGTH, MAX_FACTS } from "../../models/fact.model.js";

/**
 * The user's long-term memory: separate facts, which the model and the user
 * both change. Each change touches one fact, so chats can't undo each other's.
 *
 * @typedef {import("../../types/fact.js").Fact} Fact
 */

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

/** Divide a text at spaces into parts that fit a fact. */
function fit(text) {
  const parts = [];
  let rest = text.trim();
  while (rest.length > MAX_FACT_LENGTH) {
    const space = rest.lastIndexOf(" ", MAX_FACT_LENGTH);
    const end = space > 0 ? space : MAX_FACT_LENGTH;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end).trim();
  }
  return rest ? [...parts, rest] : parts;
}

/** One fact for each line and sentence of the old memory text. */
export const splitMemory = (text) =>
  text
    .split("\n")
    .flatMap((line) => Array.from(sentences.segment(line), ({ segment }) => segment))
    .flatMap(fit)
    .filter((part) => /[\p{L}\p{N}]/u.test(part));

/** Turn the memory from before facts into facts, once for each user. */
async function moveOldMemory(userId) {
  const old = await claimOldMemory(userId);
  const texts = splitMemory(old?.context ?? "");
  if (texts.length === 0) return;
  try {
    const savedAt = old.updatedAt ?? new Date();
    await createFacts(userId, texts.map((text) => ({ text, savedAt, savedBy: "assistant", conversation: null })));
  } catch (error) {
    await releaseOldMemory(userId);
    throw error;
  }
}

/** @param {string} userId @returns {Promise<Fact[]>} Oldest first. */
export async function getFacts(userId) {
  await moveOldMemory(userId);
  return listFacts(userId);
}

/** Short name of a fact for the model, which would get a whole id wrong more easily. */
export const factRef = ({ _id }) => String(_id).slice(-6);

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Save a new fact.
 * @param {string} userId
 * @param {{ text: string, savedBy: "assistant" | "user", conversation?: string | null }} input
 * @returns {Promise<{ fact: Fact } | { problem: "duplicate" | "full" }>}
 */
export async function addFact(userId, { text, savedBy, conversation = null }) {
  const facts = await getFacts(userId);
  if (facts.some((fact) => same(fact.text, text))) return { problem: "duplicate" };
  if (facts.length >= MAX_FACTS) return { problem: "full" };
  const [fact] = await createFacts(userId, [{ text, savedAt: new Date(), savedBy, conversation }]);
  return { fact };
}

/** The fact the model means, or `null` when there is none or it isn't clear. */
async function findByRef(userId, ref) {
  const wanted = ref.replace(/[[\]\s]/g, "").toLowerCase();
  const found = (await listFacts(userId)).filter((fact) => factRef(fact) === wanted);
  return found.length === 1 ? found[0] : null;
}

/**
 * Change a fact on the model's behalf. The old text stays in its history.
 * @returns {Promise<boolean>} `false` if there is no such fact any more.
 */
export async function updateFactByRef(userId, ref, { text, conversation }) {
  const fact = await findByRef(userId, ref);
  if (!fact) return false;
  if (fact.text === text) return true;
  return replaceFact(fact, { text, savedAt: new Date(), savedBy: "assistant", conversation });
}

/**
 * Remove a fact on the model's behalf. The user can restore it.
 * @returns {Promise<boolean>} `false` if there is no such fact any more.
 */
export async function removeFactByRef(userId, ref) {
  const fact = await findByRef(userId, ref);
  return fact !== null && removeFact(fact._id, userId);
}
