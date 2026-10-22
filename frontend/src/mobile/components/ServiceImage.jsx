import { useState } from "react";
import { categoryIcon } from "./categoryIcon";
import { categoryTone } from "./categoryTone";

/** Fixed proportions everywhere, so cards and rows in a carousel line up. */
const SHAPES = {
  card: "aspect-square w-full rounded-xl",
  row: "h-[4.25rem] w-[4.25rem] shrink-0 rounded-xl",
  hero: "aspect-[4/3] w-full",
};

/**
 * Service picture with a graceful fallback: when there is no image URL, or
 * it fails to load, the category's icon is shown on its colour tile. Every
 * size keeps a fixed ratio so cards line up.
 */
function ServiceImage({ src = "", slug = "", size = "card" }) {
  const [failed, setFailed] = useState(false);
  const Icon = categoryIcon(slug);
  const tone = categoryTone(slug);
  const shape = SHAPES[size] || SHAPES.card;

  if (src && !failed) {
    return (
      <div className={`${shape} overflow-hidden bg-slate-100`}>
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className={`${shape} flex items-center justify-center ${tone.tile}`} aria-hidden="true">
      <Icon className={`${size === "hero" ? "h-14 w-14" : "h-9 w-9"} ${tone.icon}`} />
    </div>
  );
}

export default ServiceImage;
