import { memo, useState } from "react";
import { CheckIcon, CopyIcon } from "../../../../shared/ui/Icons.jsx";
import { LogoMark } from "../../../../shared/ui/Logo.jsx";
import { useHeld } from "../../hooks/useHeld.js";
import { readableContent } from "../../lib/citations.js";
import { ApprovalCard } from "./ApprovalCard.jsx";
import { MessageFiles, SourceList, SourcesContext } from "./Citation.jsx";
import { Markdown } from "./Markdown.jsx";
import { ThinkingLine } from "./ThinkingLine.jsx";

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

const NO_SOURCES = [];

/** The model often writes a few words between two steps. Closing the line for those would make it flicker. */
const HOLD_MS = 700;

/**
 * One turn of the conversation: a bubble for the person, open serif text for
 * the assistant.
 * @param {{ message: import("../../hooks/useChat.js").UiMessage, isLast: boolean }} props
 */
export const MessageItem = memo(function MessageItem({ message, isLast }) {
  const isWorking = useHeld(Boolean(message.streaming && message.working), HOLD_MS) && Boolean(message.streaming);

  if (message.role === "user") {
    return (
      <div className="flex flex-col items-end gap-2">
        {message.files?.length > 0 && <MessageFiles files={message.files} />}
        <div className="max-w-[85%] rounded-2xl bg-bubble px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap break-words">
          {message.content}
        </div>
      </div>
    );
  }

  const { content, streaming, working, status, approvals = [], error, sources = NO_SOURCES } = message;

  return (
    <div className="group flex gap-4">
      <LogoMark className="mt-1 size-7 rounded-lg" />
      <div className="min-w-0 flex-1">
        {content && (
          <div
            className={`font-serif text-[16.5px] leading-[1.7] break-words text-ink ${streaming && !isWorking ? "streaming-caret" : ""}`}
          >
            <SourcesContext value={sources}>
              <Markdown content={content} />
            </SourcesContext>
          </div>
        )}

        {streaming && approvals.map((approval) => <ApprovalCard key={approval.id} approval={approval} />)}
        {/* Stays after the reply has ended, to close smoothly. Replies loaded from the server never had one. */}
        {working !== undefined && <ThinkingLine active={isWorking && approvals.length === 0} label={status} />}

        {error && (
          <p role="alert" className="mt-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {!streaming && <SourceList content={content} sources={sources} />}

        {!streaming && content && (
          <div
            className={`mt-2 flex items-center gap-1 transition-opacity ${
              isLast ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
            }`}
          >
            <CopyButton text={readableContent(content, sources)} />
          </div>
        )}
      </div>
    </div>
  );
});
