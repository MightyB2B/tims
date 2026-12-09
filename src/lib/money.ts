/** Pure money helpers (USD cents). */
export function money(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** Parse "12.50", "$12.50", "12" into cents. Returns null for nonsense. */
export function parseMoney(input: string | null | undefined): number | null {
  const s = String(input ?? "").replace(/[$,\s]/g, "");
  if (s === "") return 0;
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}
