/**
 * Lightweight class-name combiner. Filters out falsy values so
 * conditional Tailwind classes can be composed cleanly without
 * pulling in the full `clsx` dependency.
 *
 * @param {...(string|false|null|undefined)} classes
 * @returns {string}
 */
export function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}
