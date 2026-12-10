/** Pure receiving rules, kept apart from the database so they're unit tested. */

export type LineKind = "stock" | "part" | "tool" | "supply";

export type ReceivePlan = {
  /** What gets created: Items, Tools, or nothing for supplies. */
  makes: "item" | "tool" | "none";
  /** One record per group, each with its quantity and its share of landed cost, to the cent. */
  groups: { qty: number; cost: number }[];
  /** Status a new Item starts in. Repair parts skip the testing queue. */
  status: "received" | "in_stock" | null;
};

/** What arriving units of a line become. costs holds each arrived unit's landed cost. */
export function planReceive(kind: LineKind, separate: boolean, costs: number[]): ReceivePlan {
  if (kind === "supply" || costs.length === 0) return { makes: "none", groups: [], status: null };
  const groups = separate ? costs.map((c) => ({ qty: 1, cost: c })) : [{ qty: costs.length, cost: costs.reduce((a, b) => a + b, 0) }];
  if (kind === "tool") return { makes: "tool", groups, status: null };
  return { makes: "item", groups, status: kind === "part" ? "in_stock" : "received" };
}
