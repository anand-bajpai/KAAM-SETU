import { useEffect, useRef, useState } from "react";

/**
 * Animates a number from 0 to `end` once `start` becomes true.
 * Used for the Statistics section counters.
 *
 * @param {number} end - target value
 * @param {boolean} start - trigger the animation (e.g. on scroll into view)
 * @param {number} duration - animation duration in ms
 * @param {number} decimals - decimal places to preserve (e.g. ratings)
 */
export function useCountUp(end, start, duration = 2000, decimals = 0) {
  const [value, setValue] = useState(0);
  const frame = useRef(null);

  useEffect(() => {
    if (!start) return undefined;

    const startTime = performance.now();
    const factor = 10 ** decimals;

    const tick = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - (1 - progress) ** 3; // ease-out cubic
      const current = Math.round(end * eased * factor) / factor;
      setValue(current);

      if (progress < 1) {
        frame.current = requestAnimationFrame(tick);
      }
    };

    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [end, start, duration, decimals]);

  return value;
}
