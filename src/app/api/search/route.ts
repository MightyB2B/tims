import { NextResponse } from "next/server";
import { like, or } from "drizzle-orm";
import { db } from "@/db";
import { location } from "@/db/schema";
import { listItems } from "@/lib/inventory";
import { STATUS } from "@/lib/labels";
import { getCurrentUser } from "@/lib/session";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Not signed in", { status: 401 });
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (!q) return NextResponse.json([]);

  const items = await listItems({ q, limit: 12 });
  const pattern = `%${q}%`;
  const locs = await db.select().from(location).where(or(like(location.name, pattern), like(location.code, pattern))).limit(5);

  return NextResponse.json(
    [
      ...items.map((i) => ({
        kind: "item",
        href: `/items/${i.tag}`,
        title: i.name,
        sub: [i.tag, i.partNumber, STATUS[i.status]?.label].filter(Boolean).join(" · "),
        art: i.art,
        photo: i.coverPhotoId,
      })),
      ...locs.map((l) => ({ kind: "location", href: `/locations/${l.code}`, title: l.name, sub: `${l.code} · location`, art: "box", photo: null })),
    ],
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
