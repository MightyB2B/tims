export const TAG_RE = /^[A-Z0-9]{1,12}-\d{1,9}$/;
export const LOC_RE = /^L-\d{1,9}$/;
export const PO_RE = /^PO-\d{1,9}$/;
export const TOOL_RE = /^TL-\d{1,9}$/;
export const CUSTOMER_RE = /^CU-\d{1,9}$/;
export const TICKET_RE = /^RT-\d{1,9}$/;

/** Where a printed QR label (/s/CODE) leads: the location, tool, repair ticket, customer or item, or home for anything else. */
export function shortLinkPath(code: string): string {
  const c = code.toUpperCase();
  if (LOC_RE.test(c)) return `/locations/${c}`;
  // These come before item tags, whose pattern is broad.
  if (TOOL_RE.test(c)) return `/tools/${c}`;
  if (TICKET_RE.test(c)) return `/store/tickets/${c}`;
  if (CUSTOMER_RE.test(c)) return `/store/customers/${c}`;
  if (TAG_RE.test(c)) return `/items/${c}`;
  return "/";
}

/**
 * A redirect with a relative Location, so the browser stays on the host it asked for.
 * Don't build it from request.url: a standalone server fills that in from the address it listens on
 * (http://0.0.0.0:3000 in Docker), not from the address the phone scanned.
 */
export function redirectToPath(path: string): Response {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Only same-site paths");
  return new Response(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store" } });
}
