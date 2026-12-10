/** Pure storefront rules: phone matching, prefill, ticket money and status moves. Unit tested. */

export type TicketStatus = "checked_in" | "diagnosing" | "waiting_customer" | "waiting_parts" | "repairing" | "ready" | "collected" | "unrepairable" | "cancelled";

/** Digits only, so "(555) 123-4567", "555.123.4567" and "5551234567" all match. Null when there aren't enough to mean anything. */
export function phoneDigits(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/\D/g, "");
  return d.length >= 3 ? d.slice(0, 20) : null;
}

/** What a search box text probably was, to pre-fill "Add new customer" or "Add device". */
export function prefillCustomer(q: string): { name: string; phone: string; email: string } {
  const t = q.trim().slice(0, 120);
  if (t.includes("@")) return { name: "", phone: "", email: t };
  if (/^[\d\s()+.\-]+$/.test(t) && (phoneDigits(t)?.length ?? 0) >= 7) return { name: "", phone: t, email: "" };
  return { name: t, phone: "", email: "" };
}

/** A device search that looks like a serial or IMEI (no spaces, mostly letters and digits) fills that box; anything else is the model. */
export function prefillDevice(q: string): { model: string; serial: string; imei: string } {
  const t = q.trim().slice(0, 80);
  if (/^\d{15}$/.test(t.replace(/\s/g, ""))) return { model: "", serial: "", imei: t.replace(/\s/g, "") };
  if (/^[A-Z0-9-]{6,}$/i.test(t) && /\d/.test(t) && !/\s/.test(t)) return { model: "", serial: t, imei: "" };
  return { model: t, serial: "", imei: "" };
}

export type Money = {
  labourCents: number;
  parts: { costCents: number; priceCents: number }[];
  payments: { kind: "deposit" | "payment" | "refund"; amountCents: number }[];
};

/** What the job charges, what's been paid (deposits and payments less refunds), what's left, and the job's margin. */
export function ticketTotals(m: Money) {
  const partsPriceCents = m.parts.reduce((s, p) => s + p.priceCents, 0);
  const partsCostCents = m.parts.reduce((s, p) => s + p.costCents, 0);
  const chargeCents = m.labourCents + partsPriceCents;
  const paidCents = m.payments.reduce((s, p) => s + (p.kind === "refund" ? -p.amountCents : p.amountCents), 0);
  return { chargeCents, partsPriceCents, partsCostCents, paidCents, balanceCents: chargeCents - paidCents, marginCents: chargeCents - partsCostCents };
}

export const OPEN_STATUSES: TicketStatus[] = ["checked_in", "diagnosing", "waiting_customer", "waiting_parts", "repairing", "ready"];
export const isOpen = (s: TicketStatus) => OPEN_STATUSES.includes(s);

/** Where a ticket can go next. Open tickets move freely among open statuses or close; closed ones only as listed. */
export function nextStatuses(from: TicketStatus): TicketStatus[] {
  if (isOpen(from)) return [...OPEN_STATUSES, "collected", "unrepairable", "cancelled"].filter((s) => s !== from) as TicketStatus[];
  if (from === "unrepairable") return ["collected", "diagnosing"]; // handed back, or another go at it
  if (from === "cancelled") return ["checked_in"]; // reopened
  return []; // collected is final
}

export const canMove = (from: TicketStatus, to: TicketStatus) => nextStatuses(from).includes(to);

/** What a deleted customer becomes: the record stays for the books, the personal data goes. */
export function anonymized(now: Date) {
  return { name: "Deleted customer", phone: null, phoneDigits: null, email: null, address: null, notes: null, anonymizedAt: now, updatedAt: now };
}
