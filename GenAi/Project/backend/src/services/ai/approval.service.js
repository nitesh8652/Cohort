import { randomUUID } from "node:crypto";

/**
 * Questions to the user while a reply is being written. They are kept in
 * memory, so the answer must reach the server process that asked.
 */

/** No answer within this time counts as "no". */
const TIMEOUT_MS = 2 * 60 * 1000;

/** Proxies close a stream that stays silent for long. */
const KEEP_ALIVE_MS = 15_000;

/** @type {Map<string, { userId: string, answer: (allow: boolean) => void }>} */
const pending = new Map();

/**
 * Make the function that asks for web searches during one reply.
 * @param {Object} options
 * @param {string} options.userId Who may answer.
 * @param {AbortSignal} options.signal Ends the reply.
 * @param {(approvals: { id: string, query: string }[]) => void} options.onChange Gets all open questions whenever they change.
 * @param {() => void} options.keepAlive Called now and then while waiting.
 * @returns {(query: string) => Promise<boolean>} Whether the user allows the search. After one "no", the rest of the reply isn't asked again.
 */
export function createApprover({ userId, signal, onChange, keepAlive }) {
  let open = [];
  let refused = false;

  return async (query) => {
    if (refused) return false;
    signal.throwIfAborted();
    const id = randomUUID();
    let timer, heartbeat, onAbort;
    try {
      const answer = new Promise((resolve, reject) => {
        pending.set(id, { userId, answer: resolve });
        timer = setTimeout(resolve, TIMEOUT_MS, false);
        heartbeat = setInterval(keepAlive, KEEP_ALIVE_MS);
        onAbort = () => reject(signal.reason);
        signal.addEventListener("abort", onAbort);
      });
      open = [...open, { id, query }];
      onChange(open);
      const allowed = await answer;
      if (!allowed) refused = true;
      return allowed;
    } finally {
      clearTimeout(timer);
      clearInterval(heartbeat);
      signal.removeEventListener("abort", onAbort);
      pending.delete(id);
      open = open.filter((question) => question.id !== id);
      onChange(open);
    }
  };
}

/**
 * @param {string} id
 * @param {string} userId
 * @param {boolean} allow
 * @returns {boolean} `false` if this user has no such open question.
 */
export function answerApproval(id, userId, allow) {
  const question = pending.get(id);
  if (question?.userId !== userId) return false;
  question.answer(allow);
  return true;
}
