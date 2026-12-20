import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.jsx";
import { TextField } from "../../../../shared/ui/TextField.jsx";

/** Same limit as the server's rename validator. */
const MAX_TITLE_LENGTH = 100;

/**
 * Edits a chat's title. Mount it to open it.
 * @param {Object} props
 * @param {import("../../api/chat.api.js").Conversation} props.conversation
 * @param {(conversationId: string, title: string) => Promise<void>} props.onRename
 * @param {() => void} props.onClose
 */
export function RenameChatDialog({ conversation, onRename, onClose }) {
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const [title, setTitle] = useState(conversation.title ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    dialog?.querySelector("input")?.select();
    return () => dialog?.close();
  }, []);

  const trimmed = title.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (!trimmed || isSaving) return;
    if (trimmed === conversation.title) {
      onClose();
      return;
    }
    setIsSaving(true);
    setFailed(false);
    try {
      await onRename(conversation._id, trimmed);
      onClose();
    } catch {
      setFailed(true);
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rename-chat-title"
      onCancel={(e) => {
        // Escape: let React unmount the dialog.
        e.preventDefault();
        if (!isSaving) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-line bg-surface p-5 text-ink shadow-lg backdrop:bg-black/40"
    >
      <form onSubmit={submit}>
        <h2 id="rename-chat-title" className="mb-4 text-base font-semibold">
          Rename chat
        </h2>
        <TextField
          label="Chat name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={MAX_TITLE_LENGTH}
          autoComplete="off"
          error={failed ? "Couldn't rename this chat. Please try again." : undefined}
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" disabled={!trimmed} isLoading={isSaving}>
            Save
          </Button>
        </div>
      </form>
    </dialog>
  );
}
