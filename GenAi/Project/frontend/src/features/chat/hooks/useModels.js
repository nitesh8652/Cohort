import { useCallback, useEffect, useState } from "react";
import { listModels } from "../api/chat.api.js";

const MODEL_KEY = "talkin-model";

/** After a stopped reply, the server needs a moment to count it. */
const COUNT_DELAY_MS = 300;

const isUsedUp = ({ usage }) => usage.used >= usage.limit;

/**
 * The models that can write replies, the one the user chose, and what is left
 * of its limit for today. The choice is remembered in this browser and applies
 * to every chat from the next message on.
 * @param {boolean} isStreaming Whether a reply is arriving, as each one uses some of the limit.
 */
export function useModels(isStreaming) {
  const [{ models, resetsAt }, setLoaded] = useState(
    /** @type {{ models: import("../api/chat.api.js").ChatModel[], resetsAt: string | null }} */ ({ models: [], resetsAt: null }),
  );
  const [chosen, setChosen] = useState(() => localStorage.getItem(MODEL_KEY));
  const [refusal, setRefusal] = useState(/** @type {{ id?: string, message: string } | null} */ (null));

  // Without the list, the server uses its default and still checks the limit.
  const load = useCallback(() => listModels().then(setLoaded, () => {}), []);

  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (!isStreaming) return;
    setRefusal(null);
    return () => void setTimeout(load, COUNT_DELAY_MS);
  }, [isStreaming, load]);

  // The limits start again while the page is open.
  useEffect(() => {
    if (!resetsAt) return;
    const timer = setTimeout(load, Math.max(new Date(resetsAt).getTime() - Date.now(), 0) + 1000);
    return () => clearTimeout(timer);
  }, [resetsAt, load]);

  const choose = (id) => {
    localStorage.setItem(MODEL_KEY, id);
    setChosen(id);
  };

  const refuse = (id, message) => setRefusal({ id, message });

  // A model chosen earlier may not be offered any more.
  const current = models.find(({ id }) => id === chosen) ?? models[0];
  const usedUp = Boolean(current) && isUsedUp(current);

  let notice = null;
  if (usedUp) {
    const time = new Date(resetsAt).toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" });
    notice = `You have used up today's limit for ${current.name}. It starts again on ${time}.`;
  } else if (refusal && refusal.id === current?.id) notice = refusal.message;

  return {
    models,
    current,
    choose,
    refuse,
    /** Nothing can be sent with this model today. */
    usedUp,
    /** Why the chosen model can't be used, or `null`. */
    notice,
    /** Another model that still can be. */
    alternative: models.find((model) => model !== current && !isUsedUp(model) && model.id !== refusal?.id),
  };
}
