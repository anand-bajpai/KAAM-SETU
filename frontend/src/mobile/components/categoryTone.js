/**
 * Each category gets its own soft colour, so the grid and the cards read as a
 * colourful catalogue instead of grey placeholders. Unknown slugs use the default.
 */
const TONES = {
  electrician: { tile: "bg-amber-100", icon: "text-amber-700", solid: "bg-amber-500" },
  plumber: { tile: "bg-sky-100", icon: "text-sky-700", solid: "bg-sky-500" },
  painter: { tile: "bg-rose-100", icon: "text-rose-700", solid: "bg-rose-500" },
  carpenter: { tile: "bg-orange-100", icon: "text-orange-700", solid: "bg-orange-500" },
  "ac-repair": { tile: "bg-cyan-100", icon: "text-cyan-700", solid: "bg-cyan-500" },
  mason: { tile: "bg-stone-200", icon: "text-stone-700", solid: "bg-stone-500" },
  interior: { tile: "bg-violet-100", icon: "text-violet-700", solid: "bg-violet-500" },
  cctv: { tile: "bg-slate-200", icon: "text-slate-700", solid: "bg-slate-600" },
  cleaning: { tile: "bg-emerald-100", icon: "text-emerald-700", solid: "bg-emerald-500" },
};
const DEFAULT_TONE = { tile: "bg-navy-50", icon: "text-navy-800", solid: "bg-navy-700" };

export function categoryTone(slug) {
  return TONES[slug] || DEFAULT_TONE;
}
