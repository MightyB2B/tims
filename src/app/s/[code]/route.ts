import { NextResponse } from "next/server";
import { CUSTOMER_RE, LOC_RE, TAG_RE, TICKET_RE, TOOL_RE } from "@/lib/inventory";
import { getCurrentUser } from "@/lib/session";

/** Target of every printed QR code: opens the item, tool, location, repair ticket or customer after checking the session. */
export async function GET(request: Request, ctx: RouteContext<"/s/[code]">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  const code = (await ctx.params).code.toUpperCase();
  if (LOC_RE.test(code)) return NextResponse.redirect(new URL(`/locations/${code}`, request.url));
  // These come before item tags, whose pattern is broad.
  if (TOOL_RE.test(code)) return NextResponse.redirect(new URL(`/tools/${code}`, request.url));
  if (TICKET_RE.test(code)) return NextResponse.redirect(new URL(`/store/tickets/${code}`, request.url));
  if (CUSTOMER_RE.test(code)) return NextResponse.redirect(new URL(`/store/customers/${code}`, request.url));
  if (TAG_RE.test(code)) return NextResponse.redirect(new URL(`/items/${code}`, request.url));
  return NextResponse.redirect(new URL("/", request.url));
}
