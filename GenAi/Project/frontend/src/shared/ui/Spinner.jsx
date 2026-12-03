/**
 * Small circular loading indicator that inherits the current text colour.
 * @param {{ className?: string }} props
 */
export function Spinner({ className = "size-5" }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Full-screen loader shown while the session is being restored. */
export function FullPageLoader() {
  return (
    <div className="grid min-h-full place-items-center text-accent" role="status">
      <Spinner className="size-7" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
