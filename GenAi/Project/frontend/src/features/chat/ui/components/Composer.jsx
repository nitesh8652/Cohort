import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpIcon, StopIcon } from "../../../../shared/ui/Icons.jsx";

const MAX_HEIGHT = 240;

/** Same limit as the server's message validator. */
const MAX_WORDS = 4000;

const countWords = (text) => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * The message box: grows with its text, sends on Enter (Shift+Enter for a new
 * line), and turns into a stop button while a reply streams.
 *
 * @type {import("react").ForwardRefExoticComponent<{
 *   onSend: (text: string) => void,
 *   onStop: () => void,
 *   isStreaming: boolean,
 *   placeholder?: string,
 *   autoFocus?: boolean,
 * } & import("react").RefAttributes<{ focus: () => void, setText: (text: string) => void }>>}
 */
export const Composer = forwardRef(function Composer(
  { onSend, onStop, isStreaming, placeholder = "How can I help you today?", autoFocus = false },
  ref,
) {
  const [text, setText] = useState("");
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
  const canSend = wordCount > 0 && !isTooLong && !isStreaming;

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
      className="rounded-[20px] border border-line bg-surface p-3 shadow-[0_4px_20px_rgba(0,0,0,0.04)] transition-shadow focus-within:border-muted/40 focus-within:shadow-[0_4px_24px_rgba(0,0,0,0.08)]"
    >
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

      <div className="mt-2 flex items-center justify-between gap-3 pl-2">
        {isTooLong ? (
          <span id="composer-error" role="alert" className="text-xs text-danger">
            Message is too long: {wordCount.toLocaleString()} of {MAX_WORDS.toLocaleString()} words
          </span>
        ) : (
          <span className="hidden text-xs text-muted sm:inline">
            <kbd className="font-sans">Enter</kbd> to send · <kbd className="font-sans">Shift + Enter</kbd> for a new line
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
