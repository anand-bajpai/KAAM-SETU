/* ---------- number formatting ---------- */
export function formatCount(value) {
  if (value === undefined || value === null) return "—";
  return Number(value).toLocaleString("en-IN");
}

export function formatMoney(amount) {
  if (amount === undefined || amount === null) return "—";
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

/** ₹1.2L / ₹3.4Cr so big figures never overflow a card. */
export function formatMoneyCompact(amount) {
  if (amount === undefined || amount === null) return "—";
  const n = Number(amount);
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, "")}Cr`;
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(2).replace(/\.?0+$/, "")}L`;
  return `₹${n.toLocaleString("en-IN")}`;
}
