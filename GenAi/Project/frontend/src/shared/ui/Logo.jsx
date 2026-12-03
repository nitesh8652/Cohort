/**
 * downbot wordmark: a solid rounded square with a down chevron.
 * @param {{ inverted?: boolean }} props `inverted` for use on the accent colour.
 */
export function Logo({ inverted = false }) {
  return (
    <span className="inline-flex items-center gap-3">
      <span
        aria-hidden="true"
        className={`grid size-9 place-items-center rounded-[10px] ${inverted ? "bg-white" : "bg-accent"}`}
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none">
          <path
            d="M6 9.5l6 6 6-6"
            stroke={inverted ? "var(--color-accent)" : "#fff"}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className={`text-xl font-semibold tracking-tight ${inverted ? "text-white" : "text-ink"}`}>
        downbot
      </span>
    </span>
  );
}
