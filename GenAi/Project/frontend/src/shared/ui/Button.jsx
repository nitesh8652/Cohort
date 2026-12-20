import { Spinner } from "./Spinner.jsx";

const VARIANTS = {
  primary: "bg-accent text-accent-button-text hover:bg-accent-strong",
  secondary: "border border-line bg-surface text-ink hover:bg-paper",
  danger: "bg-danger text-paper hover:opacity-90",
};

/**
 * Solid button with an optional loading state.
 * @param {import("react").ButtonHTMLAttributes<HTMLButtonElement> & {
 *   variant?: keyof typeof VARIANTS, isLoading?: boolean, fullWidth?: boolean
 * }} props
 */
export function Button({
  variant = "primary",
  isLoading = false,
  fullWidth = false,
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-[15px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-60 ${
        fullWidth ? "w-full" : ""
      } ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {isLoading && <Spinner className="size-4" />}
      {children}
    </button>
  );
}
