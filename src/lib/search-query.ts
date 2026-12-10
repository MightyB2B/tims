/** Pure helpers for search: reading what was typed. No database access, so they're unit tested. */

export const SEARCH_KINDS = ["ticket", "customer", "device", "item", "purchase", "tool", "expense", "location", "model", "checklist"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export const SEARCH_LABEL: Record<SearchKind, string> = {
  ticket: "Repairs",
  customer: "Customers",
  device: "Devices",
  item: "Items",
  purchase: "Purchases",
  tool: "Tools",
  expense: "Expenses",
  location: "Locations",
  model: "Models",
  checklist: "Checklists",
};

/** Typed prefixes that narrow a search to one kind, such as "po: sega". */
export const PREFIXES: Record<string, SearchKind> = {
  i: "item",
  item: "item",
  po: "purchase",
  p: "purchase",
  l: "location",
  loc: "location",
  m: "model",
  model: "model",
  ck: "checklist",
  tl: "tool",
  tool: "tool",
  c: "customer",
  cu: "customer",
  t: "ticket",
  rt: "ticket",
  d: "device",
  e: "expense",
  ex: "expense",
};

export const MAX_QUERY = 80;

/** Splits "po: sega" into a kind and the text. Unknown prefixes are left in the text. */
export function parseQuery(raw: string): { kind: SearchKind | null; text: string } {
  const s = raw.trim().slice(0, MAX_QUERY + 8);
  const m = /^([a-z]{1,5}):\s*(.*)$/i.exec(s);
  const kind = m ? PREFIXES[m[1].toLowerCase()] : undefined;
  const text = (kind ? m![2] : s).trim().slice(0, MAX_QUERY);
  return { kind: kind ?? null, text };
}

/** A LIKE pattern that finds the text anywhere. %, _ and ! are escaped with !, so they match themselves. Use with ESCAPE '!'. */
export function containsPattern(text: string) {
  return `%${text.replace(/[!%_]/g, (c) => `!${c}`)}%`;
}

const CODES: { kind: SearchKind; re: RegExp }[] = [
  { kind: "purchase", re: /^PO-\d{1,9}$/ },
  { kind: "location", re: /^L-\d{1,9}$/ },
  { kind: "tool", re: /^TL-\d{1,9}$/ },
  { kind: "ticket", re: /^RT-\d{1,9}$/ },
  { kind: "customer", re: /^CU-\d{1,9}$/ },
  { kind: "item", re: /^[A-Z0-9]{1,12}-\d{1,9}$/ }, // item tags; checked last because the pattern is broad
];

/** Recognises a TIMS code (PO-0007, L-0003, TL-0002, RT-0004, CU-0012, TIMS-00042), ignoring case and spaces around it. */
export function codeKind(text: string): { kind: SearchKind; code: string } | null {
  const code = text.trim().toUpperCase();
  const hit = CODES.find((c) => c.re.test(code));
  return hit ? { kind: hit.kind, code } : null;
}
