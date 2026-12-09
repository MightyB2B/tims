/** Pure: an order's status follows from its lines and parcels. Only "cancelled" is set by hand. */
export type PoStatus = "ordered" | "in_transit" | "ready" | "partial" | "received" | "cancelled";

export function derivePoStatus(current: PoStatus, lines: { qty: number; receivedQty: number }[], ships: { status: string }[]): PoStatus {
  if (current === "cancelled") return "cancelled";
  const units = lines.reduce((s, l) => s + l.qty, 0);
  const got = lines.reduce((s, l) => s + Math.min(l.receivedQty, l.qty), 0);
  if (units > 0 && got >= units) return "received";
  if (got > 0) return "partial";
  if (ships.length && ships.every((s) => s.status === "delivered")) return "ready";
  if (ships.some((s) => ["in_transit", "out_for_delivery", "delivered", "exception"].includes(s.status))) return "in_transit";
  return "ordered";
}

