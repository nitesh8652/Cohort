import { useSteadyLabel } from "../../hooks/useSteadyLabel.js";

/**
 * What the assistant is doing, such as "Searching lease.pdf…". It stays in the
 * page while a reply streams and only opens and closes, so that it moves
 * smoothly and the text around it doesn't jump.
 * @param {{ active: boolean, label?: string | null }} props
 */
export function ThinkingLine({ active, label }) {
  const shown = useSteadyLabel(label, "Thinking…");

  return (
    <div className="thinking-line" data-active={active} aria-hidden={!active}>
      <div className="min-h-0 overflow-hidden">
        <span className="flex h-9 items-center gap-1" role="status">
          {[0, 200, 400].map((delay) => (
            <span
              key={delay}
              className="thinking-dot size-1.5 shrink-0 rounded-full bg-muted"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
          {/* The key starts the fade again for each new label. */}
          <span key={shown} className="fade-in ml-2 min-w-0 truncate text-sm text-muted" title={shown}>
            {shown}
          </span>
        </span>
      </div>
    </div>
  );
}
