import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Alert } from "../../../../shared/ui/Alert.jsx";
import { Button } from "../../../../shared/ui/Button.jsx";
import { ArrowLeftIcon } from "../../../../shared/ui/Icons.jsx";
import { Spinner } from "../../../../shared/ui/Spinner.jsx";
import { TextField } from "../../../../shared/ui/TextField.jsx";
import { useMemory } from "../../hooks/useMemory.js";
import { FactItem, MAX_FACT_LENGTH } from "../components/FactItem.jsx";

/** @param {{ onAdd: (text: string) => Promise<string | null> }} props */
function AddFact({ onAdd }) {
  const [text, setText] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || isAdding) return;
    setIsAdding(true);
    const problem = await onAdd(text.trim());
    setIsAdding(false);
    setError(problem ?? "");
    if (!problem) setText("");
  };

  return (
    <form onSubmit={submit} className="flex items-start gap-2">
      <TextField
        label="Add a fact"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError("");
        }}
        readOnly={isAdding}
        maxLength={MAX_FACT_LENGTH}
        placeholder="I prefer short answers with code examples"
        autoComplete="off"
        error={error || undefined}
        className="min-w-0 flex-1"
      />
      <Button type="submit" disabled={!text.trim()} isLoading={isAdding} className="mt-7">
        Add
      </Button>
    </form>
  );
}

/** `/settings/memory` — the facts that are sent to the assistant with every message. */
export default function MemoryPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { status, facts, removed, error, reload, add, edit, remove, restore } = useMemory();

  useEffect(() => {
    document.title = "Memory · talkin";
  }, []);

  // "default" means the page was opened directly, so there is no chat to go back to.
  const goBack = () => (location.key === "default" ? navigate("/") : navigate(-1));

  const list = (items) => (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {items.map((fact) => (
        <FactItem key={fact.id} fact={fact} onEdit={edit} onDelete={remove} onRestore={restore} />
      ))}
    </ul>
  );

  return (
    <main className="scroll-thin h-full overflow-y-auto bg-paper px-4 py-6 sm:px-6">
      <div className="mx-auto w-full max-w-2xl">
        <button
          type="button"
          onClick={goBack}
          className="-ml-2 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-bubble hover:text-ink"
        >
          <ArrowLeftIcon className="size-4" />
          Back to chat
        </button>

        <h1 className="mt-6 font-serif text-3xl tracking-tight">Memory</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Facts talkin knows about you, sent with every message. talkin also adds, updates and removes facts when it learns
          something about you in a chat.
        </p>

        {status === "loading" && (
          <div className="grid place-items-center py-20 text-muted" role="status">
            <Spinner className="size-6" />
            <span className="sr-only">Loading memory</span>
          </div>
        )}

        {status === "error" && (
          <div className="mt-6 space-y-4">
            <Alert message={error} />
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          </div>
        )}

        {status === "ready" && (
          <div className="mt-6 space-y-6 pb-10">
            <AddFact onAdd={add} />
            {facts.length > 0 ? list(facts) : <p className="py-6 text-center text-sm text-muted">Nothing is saved about you yet.</p>}
            {removed.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-medium">Removed by talkin</h2>
                <p className="text-xs text-muted">No longer used, and deleted for good after 30 days.</p>
                {list(removed)}
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
