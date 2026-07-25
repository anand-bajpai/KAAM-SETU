import { useEffect, useRef, useState } from "react";

/**
 * Returns a ref to attach to a DOM node and a boolean that flips to
 * true once the node enters the viewport. Backing implementation for
 * every scroll-reveal animation on the landing page.
 *
 * @param {Object} options
 * @param {number} options.threshold
 * @param {boolean} options.once - only trigger the reveal one time
 */
export function useScrollReveal({ threshold = 0.2, once = true } = {}) {
  const ref = useRef(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          if (once) observer.unobserve(node);
        } else if (!once) {
          setIsVisible(false);
        }
      },
      { threshold }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold, once]);

  return [ref, isVisible];
}
