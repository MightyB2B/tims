import { readPhoto } from "@/lib/photos";
import { getCurrentUser } from "@/lib/session";

/** Photos are private: every request is checked against the session. */
export async function GET(request: Request, ctx: RouteContext<"/photos/[id]">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { id } = await ctx.params;
  const size = new URL(request.url).searchParams.get("s") === "t" ? "thumb" : "full";
  const data = await readPhoto(id, size);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    },
  });
}
