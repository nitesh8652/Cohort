import { useState } from "react";
import { toApiError } from "../../../../shared/api/apiError.js";
import { Button } from "../../../../shared/ui/Button.jsx";
import { answerApproval } from "../../api/chat.api.js";

/**
 * Asks whether the assistant may search the web in a chat with files. It shows
 * the exact search text, as hidden text in a file could make the assistant put
 * private details in it. The server takes the card away once it is answered.
 * @param {{ approval: { id: string, query: string } }} props
 */
export function ApprovalCard({ approval }) {
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");

  const answer = async (allow) => {
    setIsSending(true);
    setError("");
    try {
      await answerApproval(approval.id, allow);
    } catch (err) {
      setError(toApiError(err).message);
      setIsSending(false);
    }
  };

  return (
    <section role="group" aria-label="Permission to search the web" className="fade-in my-2 rounded-xl border border-line bg-surface p-4">
      <p role="status" className="text-sm font-medium">
        Search the web for this?
      </p>
      <p className="mt-2 rounded-lg bg-bubble px-3 py-2 font-mono text-sm break-words whitespace-pre-wrap">{approval.query}</p>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        This text leaves the app. Don't allow it if it contains private details from your files or memory.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => answer(false)} disabled={isSending} className="h-9! px-4! text-sm!">
          Don't allow
        </Button>
        <Button onClick={() => answer(true)} disabled={isSending} className="h-9! px-4! text-sm!">
          Allow
        </Button>
      </div>
    </section>
  );
}
