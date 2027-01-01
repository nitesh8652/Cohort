/**
 * The TalkIn mark on its own (the chat-bubble emblem, no wordmark).
 * @param {{ className?: string }} props
 */
export function LogoMark({ className = "size-9" }) {
  return <img src="/talkin-mark.png" alt="" aria-hidden="true" draggable="false" className={`shrink-0 object-contain ${className}`} />;
}

/**
 * TalkIn logo: emblem + wordmark.
 * Dark text on light backgrounds, white text on dark ones; the theme picks which (see index.css).
 * @param {{ inverted?: boolean, className?: string }} props `inverted` forces the white version, for coloured panels.
 */
export function Logo({ inverted = false, className = "h-9" }) {
  if (inverted) {
    return <img src="/talkin-logo-dark.png" alt="TalkIn" draggable="false" className={`w-auto object-contain ${className}`} />;
  }
  return (
    <span className="inline-flex">
      <img src="/talkin-logo-light.png" alt="TalkIn" draggable="false" className={`logo-on-light w-auto object-contain ${className}`} />
      <img src="/talkin-logo-dark.png" alt="TalkIn" draggable="false" className={`logo-on-dark w-auto object-contain ${className}`} />
    </span>
  );
}
