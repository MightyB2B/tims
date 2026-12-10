import { getCurrentUser } from "@/lib/session";
import { redirectToPath, shortLinkPath } from "@/lib/short-link";

/** Target of every printed QR label: opens the item, location, tool, repair ticket or customer after checking the session. */
export async function GET(_request: Request, ctx: RouteContext<"/s/[code]">) {
  const user = await getCurrentUser();
  if (!user) return redirectToPath("/login");
  return redirectToPath(shortLinkPath((await ctx.params).code));
}
