import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpIcon, PaperclipIcon, StopIcon } from "../../../../shared/ui/Icons.jsx";
import { ACCEPTED_FILES } from "../../hooks/useAttachments.js";
import { Button } from "../../../../shared/ui/Button.jsx";
import { AttachmentList } from "./AttachmentList.jsx";

const MAX_HEIGHT = 240;

/** Same limit as the server's message validator. */
const MAX_WORDS = 4000;

/** What is left of today's limit, in few words. */
function remaining({ unit, limit, used }) {
  const left = Math.max(limit - used, 0);
  if (unit === "messages") return `${left} of ${limit} left today`;
  return `${left === 0 ? 0 : Math.max(Math.round((left / limit) * 100), 1)}% left today`;
}

const countWords = (text) => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * The message box: grows with its text, sends on Enter (Shift+Enter for a new
 * line), and turns into a stop button while a reply streams. Files can be
 * attached with the paperclip or dropped on it.
 *
 * @type {import("react").ForwardRefExoticComponent<{
 *   onSend: (text: string) => void,
 *   onStop: () => void,
 *   isStreaming: boolean,
 *   files: ReturnType<typeof import("../../hooks/useAttachments.js").useAttachments>,
 *   models?: ReturnType<typeof import("../../hooks/useModels.js").useModels>,
 *   placeholder?: string,
 *   autoFocus?: boolean,
 * } & import("react").RefAttributes<{ focus: () => void, setText: (text: string) => void }>>}
 */
export const Composer = forwardRef(function Composer(
  { onSend, onStop, isStreaming, files, models, placeholder = "How can I help you today?", autoFocus = false },
  ref,
) {
  const [text, setText] = useState("");
  const [isDropTarget, setIsDropTarget] = useState(false);
  const fileInputRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const textareaRef = useRef(/** @type {HTMLTextAreaElement | null} */ (null));

  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
    setText: (value) => {
      setText(value);
      textareaRef.current?.focus();
    },
  }));

  // Grow the textarea to fit its content, up to MAX_HEIGHT.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  const wordCount = countWords(text);
  const isTooLong = wordCount > MAX_WORDS;
  const canSend = wordCount > 0 && !isTooLong && !isStreaming && !files.isBusy && !models?.usedUp;

  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText("");
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setIsDropTarget(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setIsDropTarget(false);
      }}
      onDrop={(e) => {
        setIsDropTarget(false);
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        files.add(e.dataTransfer.files);
      }}
      className={`rounded-[20px] border ${isDropTarget ? "border-accent" : "border-line"} bg-surface p-3 shadow-[0_4px_20px_rgba(0,0,0,0.04)] transition-shadow focus-within:border-muted/40 focus-within:shadow-[0_4px_24px_rgba(0,0,0,0.08)]`}
    >
      {models?.notice && !isStreaming && (
        <div role="alert" className="mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-bubble px-4 py-3 text-sm">
          <p className="min-w-48 flex-1">{models.notice}</p>
          {models.alternative && (
            <Button
              onClick={() => {
                models.choose(models.alternative.id);
                textareaRef.current?.focus();
              }}
              className="h-9! px-4! text-sm!"
            >
              Switch to {models.alternative.name}
            </Button>
          )}
        </div>
      )}
      <AttachmentList attachments={files.unsent} onRemove={files.remove} />
      <label htmlFor="composer" className="sr-only">
        Message
      </label>
      <textarea
        id="composer"
        ref={textareaRef}
        rows={1}
        value={text}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-invalid={isTooLong || undefined}
        aria-describedby={isTooLong ? "composer-error" : undefined}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        className="scroll-thin block max-h-60 w-full resize-none bg-transparent px-2 pt-1 text-[15px] leading-relaxed text-ink placeholder:text-muted focus:outline-none"
      />

      <div className="mt-2 flex items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          accept={ACCEPTED_FILES}
          onChange={(e) => {
            files.add(e.target.files);
            e.target.value = ""; // so the same file can be chosen again
            textareaRef.current?.focus();
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach files"
          title="Attach PDFs or images up to 10 MB, or Word, PowerPoint, Excel, CSV or text files up to 2 MB"
          className="grid size-9 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-bubble hover:text-ink"
        >
          <PaperclipIcon className="size-[18px]" />
        </button>

        {models?.models.length > 1 && (
          <select
            value={models.current.id}
            onChange={(e) => models.choose(e.target.value)}
            aria-label="Model"
            title="Model that writes the replies"
            className="h-9 min-w-0 shrink-0 cursor-pointer rounded-xl bg-surface px-2 text-xs text-muted transition-colors hover:bg-bubble hover:text-ink"
          >
            {models.models.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}

        {models?.current && (
          <span
            className="shrink-0 text-xs text-muted"
            title={`${models.current.usage.used.toLocaleString()} of ${models.current.usage.limit.toLocaleString()} ${models.current.usage.unit} used today with ${models.current.name}`}
          >
            {remaining(models.current.usage)}
          </span>
        )}

        {isTooLong && (
          <span id="composer-error" role="alert" className="text-xs text-danger">
            Message is too long: {wordCount.toLocaleString()} of {MAX_WORDS.toLocaleString()} words
          </span>
        )}

        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop response"
            title="Stop"
            className="ml-auto grid size-9 place-items-center rounded-xl bg-ink text-paper transition-opacity hover:opacity-85"
          >
            <StopIcon />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send message"
            title="Send"
            className="ml-auto grid size-9 place-items-center rounded-xl bg-accent text-accent-button-text transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowUpIcon className="size-[18px]" />
          </button>
        )}
      </div>
    </form>
  );
});
