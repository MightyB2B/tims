import { NextResponse } from "next/server";
import { z } from "zod";
import { search } from "@/lib/search";
import { hasRole } from "@/lib/roles";
import { getCurrentUser } from "@/lib/session";

const Body = z.object({ q: z.string().max(200) });
const headers = { "Cache-Control": "private, no-store" };

/**
 * The ⌘K search. It's a POST so what was typed (including customer names and phone numbers)
 * stays out of URLs and so out of proxy access logs. The proxy's Origin check covers it like any POST.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Not signed in", { status: 401 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return new NextResponse("Bad request", { status: 400 });
  return NextResponse.json(await search(body.data.q, 5, hasRole(user.role, "editor")), { headers });
}
