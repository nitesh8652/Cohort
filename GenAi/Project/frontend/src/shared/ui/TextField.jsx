import { useId, useState } from "react";

/**
 * Labelled text input with an inline error and, for passwords, a show/hide toggle.
 * @param {import("react").InputHTMLAttributes<HTMLInputElement> & {
 *   label: string, error?: string, hint?: string
 * }} props
 */
export function TextField({ label, error, hint, type = "text", className = "", ...inputProps }) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === "password";
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className={`space-y-2 ${className}`}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && revealed ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`h-12 w-full rounded-xl border bg-surface px-4 text-[15px] text-ink transition-colors duration-150 placeholder:text-muted/70 focus:outline-none focus:ring-4 ${
            isPassword ? "pr-16" : ""
          } ${
            error
              ? "border-danger focus:border-danger focus:ring-danger-soft"
              : "border-line focus:border-accent focus:ring-accent-soft"
          }`}
          {...inputProps}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((value) => !value)}
            className="absolute inset-y-0 right-2 my-auto h-8 rounded-lg px-3 text-xs font-medium text-muted hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            aria-label={revealed ? "Hide password" : "Show password"}
          >
            {revealed ? "Hide" : "Show"}
          </button>
        )}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
