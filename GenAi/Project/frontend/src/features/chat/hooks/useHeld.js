import { useEffect, useState } from "react";

/**
 * Follow a flag, but stay on for a moment after it goes off. If it comes back
 * within that time, nothing changes on the screen.
 * @param {boolean} value
 * @param {number} holdMs
 * @returns {boolean}
 */
export function useHeld(value, holdMs) {
  const [held, setHeld] = useState(value);

  useEffect(() => {
    if (value === held) return;
    const timer = setTimeout(setHeld, value ? 0 : holdMs, value);
    return () => clearTimeout(timer);
  }, [value, held, holdMs]);

  return value || held;
}
