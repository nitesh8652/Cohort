import { useEffect, useRef, useState } from "react";

/** A step stays readable for at least this long, however fast it ran. */
const MIN_SHOWN_MS = 900;

/** Wait this long before going back to the idle label, as another step often follows at once. */
const IDLE_DELAY_MS = 600;

/**
 * Follow a label that can change many times a second without flickering.
 * Steps that come and go while another is still shown are skipped.
 * @param {string | null | undefined} label What is being done now, if known.
 * @param {string} idle Shown when it is not.
 * @returns {string}
 */
export function useSteadyLabel(label, idle) {
  const next = label || idle;
  const [shown, setShown] = useState(next);
  const shownSinceRef = useRef(0);

  useEffect(() => {
    shownSinceRef.current = Date.now();
  }, [shown]);

  useEffect(() => {
    if (next === shown) return;
    // The idle label itself may be replaced at once.
    const remaining = shown === idle ? 0 : MIN_SHOWN_MS - (Date.now() - shownSinceRef.current);
    const timer = setTimeout(setShown, Math.max(remaining, next === idle ? IDLE_DELAY_MS : 0), next);
    return () => clearTimeout(timer);
  }, [next, shown, idle]);

  return shown;
}
