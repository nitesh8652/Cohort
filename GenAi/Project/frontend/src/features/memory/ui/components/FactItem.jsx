import { useState } from "react";
import { Link } from "react-router";
import { Alert } from "../../../../shared/ui/Alert.jsx";
import { PencilIcon, TrashIcon } from "../../../../shared/ui/Icons.jsx";

/** Same limit as the server's memory validator. */
export const MAX_FACT_LENGTH = 300;

const formatDate = (date) => new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const smallButton =
  "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-soft disabled:opacity-60";
const quiet = `${smallButton} text-muted hover:bg-bubble hover:text-ink`;
const danger = `${smallButton} text-danger hover:bg-danger-soft`;
const iconButton = "grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-bubble hover:text-ink";

/** Date and origin of a fact: "3 Mar 2026 · from Moving house". */
function Origin({ savedAt, savedBy, chat }) {
  return (
    <>
      {formatDate(savedAt)}
      {savedBy === "user" && " · written by you"}
      {chat && (
        <>
          {" · from "}
          <Link to={`/chat/${chat.id}`} className="underline underline-offset-2 hover:text-ink">
            {chat.title}
          </Link>
        </>
      )}
    </>
  );
}

/**
 * One fact, which can be edited in place. A removed one can only be restored or deleted.
 * @param {Object} props
 * @param {import("../../api/memory.api.js").Fact} props.fact
 * @param {(factId: string, text: string) => Promise<string | null>} props.onEdit Resolves to an error message or `null`.
 * @param {(factId: string) => Promise<string | null>} props.onDelete
 * @param {(factId: string) => Promise<string | null>} props.onRestore
 */
export function FactItem({ fact, onEdit, onDelete, onRestore }) {
  const [mode, setMode] = useState(/** @type {"view" | "edit" | "delete"} */ ("view"));
  const [text, setText] = useState(fact.text);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action) => {
    setIsBusy(true);
    setError("");
    const problem = await action();
    setIsBusy(false);
    if (problem) setError(problem);
    else setMode("view");
  };

  const open = (next) => {
    setText(fact.text);
    setError("");
    setMode(next);
  };

  const submit = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    if (trimmed === fact.text) setMode("view");
    else run(() => onEdit(fact.id, trimmed));
  };

  return (
    <li className="space-y-2 px-4 py-3">
      {mode === "edit" ? (
        <form onSubmit={submit} className="space-y-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) submit(e);
              if (e.key === "Escape") setMode("view");
            }}
            maxLength={MAX_FACT_LENGTH}
            rows={2}
            autoFocus
            aria-label="Fact"
            className="block w-full resize-none rounded-lg border border-line bg-paper px-3 py-2 text-[15px] text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-soft"
          />
          <div className="flex justify-end gap-1">
            <button type="button" onClick={() => setMode("view")} disabled={isBusy} className={quiet}>
              Cancel
            </button>
            <button type="submit" disabled={isBusy || !text.trim()} className={`${smallButton} bg-accent text-accent-button-text hover:bg-accent-strong`}>
              Save
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className={`text-[15px] leading-relaxed break-words ${fact.removedAt ? "text-muted line-through" : ""}`}>{fact.text}</p>
            <p className="mt-0.5 text-xs text-muted">
              <Origin {...fact} />
            </p>
            {fact.history.length > 0 && (
              <details className="mt-1 text-xs text-muted">
                <summary className="cursor-pointer hover:text-ink">Earlier versions</summary>
                <ul className="mt-1 space-y-1 border-l border-line pl-3">
                  {fact.history.toReversed().map((old) => (
                    <li key={old.savedAt} className="break-words">
                      {old.text} (<Origin {...old} />)
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          {mode === "delete" ? (
            <div className="flex shrink-0 gap-1">
              <button type="button" onClick={() => setMode("view")} disabled={isBusy} className={quiet}>
                Keep
              </button>
              <button type="button" onClick={() => run(() => onDelete(fact.id))} disabled={isBusy} autoFocus className={danger}>
                Delete for good
              </button>
            </div>
          ) : (
            <div className="flex shrink-0 gap-1">
              {fact.removedAt ? (
                <button type="button" onClick={() => run(() => onRestore(fact.id))} disabled={isBusy} className={quiet}>
                  Restore
                </button>
              ) : (
                <button type="button" onClick={() => open("edit")} aria-label="Edit fact" title="Edit" className={iconButton}>
                  <PencilIcon className="size-4" />
                </button>
              )}
              <button type="button" onClick={() => open("delete")} aria-label="Delete fact" title="Delete" className={iconButton}>
                <TrashIcon className="size-4" />
              </button>
            </div>
          )}
        </div>
      )}
      <Alert message={error} />
    </li>
  );
}
