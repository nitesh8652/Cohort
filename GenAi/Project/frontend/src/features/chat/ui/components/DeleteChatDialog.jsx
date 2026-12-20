import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.jsx";

/**
 * Asks before deleting a chat. Mount it to open it.
 * @param {Object} props
 * @param {import("../../api/chat.api.js").Conversation} props.conversation
 * @param {(conversationId: string) => Promise<void>} props.onDelete
 * @param {() => void} props.onClose
 */
export function DeleteChatDialog({ conversation, onDelete, onClose }) {
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const [isDeleting, setIsDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const confirm = async () => {
    setIsDeleting(true);
    setFailed(false);
    try {
      await onDelete(conversation._id);
      onClose();
    } catch {
      setFailed(true);
      setIsDeleting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="delete-chat-title"
      onCancel={(e) => {
        // Escape: let React unmount the dialog.
        e.preventDefault();
        if (!isDeleting) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-line bg-surface p-5 text-ink shadow-lg backdrop:bg-black/40"
    >
      <h2 id="delete-chat-title" className="text-base font-semibold">
        Delete chat?
      </h2>
      <p className="mt-2 text-sm break-words text-muted">
        "{conversation.title || "New conversation"}" and all its messages will be permanently deleted.
      </p>
      {failed && (
        <p role="alert" className="mt-3 text-sm text-danger">
          Couldn't delete this chat. Please try again.
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={isDeleting}>
          Cancel
        </Button>
        <Button variant="danger" onClick={confirm} isLoading={isDeleting}>
          Delete
        </Button>
      </div>
    </dialog>
  );
}
