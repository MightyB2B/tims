import { eq } from "drizzle-orm";
import { db } from "@/db";
import { location } from "@/db/schema";
import { PageHead } from "@/components/ui";
import { LOC_RE, locationLabel } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { Scanner } from "./scanner";

export const metadata = { title: "Scan" };

export default async function ScanPage({ searchParams }: PageProps<"/scan">) {
  await requireUser("editor");
  const into = (await searchParams).into;
  let initial: { code: string; path: string } | null = null;
  if (typeof into === "string" && LOC_RE.test(into.toUpperCase())) {
    const loc = await db.query.location.findFirst({ where: eq(location.code, into.toUpperCase()) });
    if (loc) initial = { code: loc.code, path: locationLabel(await db.select().from(location), loc.id) };
  }
  return (
    <div className="mx-auto max-w-xl">
      <PageHead title="Scan" sub="Scan a shelf or bin label, then the items going onto it. Each one is moved as you scan." />
      <Scanner initialTarget={initial} />
    </div>
  );
}
