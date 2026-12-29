import { useCallback, useEffect, useState } from "react";
import { toApiError } from "../../../shared/api/apiError.js";
import { addFact, deleteFact, editFact, fetchMemory, restoreFact } from "../api/memory.api.js";

const messageOf = (error) => {
  const { message, fieldErrors } = toApiError(error);
  return fieldErrors.text ?? message;
};

/**
 * The user's facts. `add`, `edit`, `remove` and `restore` reload the list, as a
 * chat may have changed it too, and resolve to an error message or `null`.
 */
export function useMemory() {
  const [status, setStatus] = useState(/** @type {"loading" | "ready" | "error"} */ ("loading"));
  const [memory, setMemory] = useState(
    /** @type {{ facts: import("../api/memory.api.js").Fact[], removed: import("../api/memory.api.js").Fact[] }} */ ({ facts: [], removed: [] }),
  );
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setMemory(await fetchMemory());
      setStatus("ready");
    } catch (err) {
      setError(messageOf(err));
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const change = (action) => async (...args) => {
    let problem = null;
    try {
      await action(...args);
    } catch (err) {
      problem = messageOf(err);
    }
    try {
      setMemory(await fetchMemory());
    } catch {
      problem ??= "The list could not be refreshed. Reload the page to see your change.";
    }
    return problem;
  };

  return {
    ...memory,
    status,
    error,
    reload: load,
    add: change(addFact),
    edit: change(editFact),
    remove: change(deleteFact),
    restore: change(restoreFact),
  };
}
