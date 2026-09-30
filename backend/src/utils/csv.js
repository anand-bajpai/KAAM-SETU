/**
 * Minimal RFC 4180 CSV builder with spreadsheet-formula-injection protection:
 * any text cell starting with = + - @ (or tab/CR) is prefixed with a single
 * quote so Excel/Sheets never evaluate user-controlled content.
 */
function escapeCell(value) {
  if (value === null || value === undefined) return "";
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(columns, rows) {
  const header = columns.map((c) => escapeCell(c.label)).join(",");
  const lines = rows.map((row) => columns.map((c) => escapeCell(c.value(row))).join(","));
  return [header, ...lines].join("\r\n") + "\r\n";
}

export default { toCsv };
