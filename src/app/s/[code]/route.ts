import { NextResponse } from "next/server";
import { LOC_RE, TAG_RE, TOOL_RE } from "@/lib/inventory";
import { getCurrentUser } from "@/lib/session";

/** Target of every printed QR label: opens the item, tool or location after checking the session. */
export async function GET(request: Request, ctx: RouteContext<"/s/[code]">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  const code = (await ctx.params).code.toUpperCase();
  if (LOC_RE.test(code)) return NextResponse.redirect(new URL(`/locations/${code}`, request.url));
  if (TOOL_RE.test(code)) return NextResponse.redirect(new URL(`/tools/${code}`, request.url)); // before item tags, whose pattern is broad
  if (TAG_RE.test(code)) return NextResponse.redirect(new URL(`/items/${code}`, request.url));
  return NextResponse.redirect(new URL("/", request.url));
}
