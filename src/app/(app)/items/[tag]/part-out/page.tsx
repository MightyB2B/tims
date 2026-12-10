import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { item } from "@/db/schema";
import { PageHead } from "@/components/ui";
import { getItemByTag, listCategories, listLocations, locationLabel } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { getModel, modelLabel } from "@/lib/test-data";
import { partOutAction, type PartRow } from "./actions";
import { PartOutForm } from "./part-out-form";

export async function generateMetadata({ params }: PageProps<"/items/[tag]/part-out">) {
  return { title: `Part out ${(await params).tag.toUpperCase()}` };
}

export default async function PartOutPage({ params }: PageProps<"/items/[tag]/part-out">) {
  await requireUser("editor");
  const row = await getItemByTag((await params).tag.toUpperCase());
  if (!row) notFound();
  const it = row.item;
  if (["parted_out", "sold", "scrapped", "used"].includes(it.status)) redirect(`/items/${it.tag}`);

  const [cats, locs, m, allocated] = await Promise.all([
    listCategories(),
    listLocations(),
    it.modelId ? getModel(it.modelId) : null,
    db.select({ c: sql<number>`coalesce(sum(${item.costCents}), 0)` }).from(item).where(eq(item.parentId, it.id)).get(),
  ]);
  const ic = cats.find((c) => /^ics?$|chips?/i.test(c.name));
  const rows: PartRow[] = (m?.parts ?? []).map((p) => ({
    name: p.name,
    kind: p.kind,
    categoryId: p.categoryId ? String(p.categoryId) : p.kind === "ic" && ic ? String(ic.id) : "",
    partNumber: "",
    marking: "",
    value: p.valueCents ? (p.valueCents / 100).toFixed(2) : "",
  }));

  return (
    <>
      <nav className="mb-1 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href={`/items/${it.tag}`} className="hover:text-ink">
          {it.name}
        </Link>{" "}
        / Part out
      </nav>
      <PageHead
        title={`Part out ${it.name}`}
        sub={
          m
            ? `Starting from ${modelLabel(m)}'s part list. Remove what isn't there, add what is.`
            : "List what you're pulling. Each part gets its own tag and a share of the cost. Link a Model to start from a part list next time."
        }
      />
      <PartOutForm
        action={partOutAction.bind(null, it.tag)}
        parent={{ tag: it.tag, name: it.name, costCents: it.costCents, allocatedCents: Number(allocated?.c ?? 0), locationId: it.locationId }}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        locations={locs.map((l) => ({ id: l.id, label: locationLabel(locs, l.id) })).sort((a, b) => a.label.localeCompare(b.label))}
        initialRows={rows}
        icCategoryId={ic?.id ?? null}
      />
    </>
  );
}
