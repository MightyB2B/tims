import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { getItemByTag, listCategories, listLocations, locationLabel } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { updateItemAction } from "../../actions";
import { modelLabel, modelOptions } from "@/lib/test-data";
import { ItemForm } from "../../item-form";

export const metadata = { title: "Edit item" };

export default async function EditItemPage({ params }: PageProps<"/items/[tag]/edit">) {
  await requireUser("editor");
  const { tag } = await params;
  const row = await getItemByTag(tag.toUpperCase());
  if (!row) notFound();
  const it = row.item;
  const [cats, locs, models] = await Promise.all([listCategories(), listLocations(), modelOptions()]);
  const s = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));

  return (
    <>
      <PageHead title={`Edit ${it.name}`} sub={<span className="font-mono">{it.tag}</span>} />
      <ItemForm
        action={updateItemAction.bind(null, it.tag)}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        models={models.map((m) => ({ id: m.id, label: modelLabel(m) }))}
        locations={locs.map((l) => ({ id: l.id, label: locationLabel(locs, l.id) })).sort((a, b) => a.label.localeCompare(b.label))}
        initial={{
          name: it.name,
          brand: s(it.brand),
          model: s(it.model),
          partNumber: s(it.partNumber),
          serial: s(it.serial),
          notes: s(it.notes),
          categoryId: s(it.categoryId),
          modelId: s(it.modelId),
          locationId: s(it.locationId),
          status: it.status,
          testResult: it.testResult,
          grade: s(it.grade),
          quantity: String(it.quantity),
          cost: (it.costCents / 100).toFixed(2),
        }}
        cancelHref={`/items/${it.tag}`}
        submitLabel="Save changes"
      />
    </>
  );
}
