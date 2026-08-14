/**
 * Reusable star rating — read-only mode for displaying an existing
 * rating (worker profile, review list) and interactive mode for
 * collecting one (ReviewForm). Deliberately dependency-free: five
 * inline buttons/spans, no icon or star-rating library.
 */
function StarRating({ value = 0, onChange, readOnly = false, size = "md" }) {
  const sizeClass = size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-lg";

  return (
    <div className={`inline-flex items-center gap-0.5 ${sizeClass}`} role={readOnly ? "img" : "radiogroup"}
      aria-label={readOnly ? `${value} out of 5 stars` : "Rating"}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= Math.round(value);
        if (readOnly) {
          return (
            <span key={n} aria-hidden="true" className={filled ? "text-amber-400" : "text-slate-300"}>
              ★
            </span>
          );
        }
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onClick={() => onChange?.(n)}
            className={`leading-none transition ${filled ? "text-amber-400" : "text-slate-300"} hover:text-amber-400`}
          >
            ★
          </button>
        );
      })}
    </div>
  );
}

export default StarRating;
