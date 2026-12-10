import { memo, useState } from "react";
import { CheckIcon, CopyIcon } from "../../../../shared/ui/Icons.jsx";
import { LogoMark } from "../../../../shared/ui/Logo.jsx";
import { Markdown } from "./Markdown.jsx";

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: nothing to do.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : "Copy reply"}
      title={copied ? "Copied" : "Copy"}
      className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-bubble hover:text-ink"
    >
      {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
    </button>
  );
}

function ThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-2" role="status" aria-label="Thinking">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 animate-bounce rounded-full bg-muted"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

/**
 * One turn of the conversation: a bubble for the person, open serif text for
 * the assistant.
 * @param {{ message: import("../../hooks/useChat.js").UiMessage, isLast: boolean }} props
 */
export const MessageItem = memo(function MessageItem({ message, isLast }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl bg-bubble px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap break-words">
          {message.content}
        </div>
      </div>
    );
  }

  const { content, streaming, error } = message;

  return (
    <div className="group flex gap-4">
      <LogoMark className={`mt-1 size-7 rounded-lg ${streaming ? "animate-pulse" : ""}`} />
      <div className="min-w-0 flex-1">
        {content ? (
          <div
            className={`font-serif text-[16.5px] leading-[1.7] break-words text-ink ${streaming ? "streaming-caret" : ""}`}
          >
            <Markdown content={content} />
          </div>
        ) : (
          streaming && <ThinkingDots />
        )}

        {error && (
          <p role="alert" className="mt-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {!streaming && content && (
          <div
            className={`mt-2 flex items-center gap-1 transition-opacity ${
              isLast ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
            }`}
          >
            <CopyButton text={content} />
          </div>
        )}
      </div>
    </div>
  );
});
