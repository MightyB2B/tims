import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { getItemByTag, listCategories, listLocations, locationLabel } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { createItemAction } from "../actions";
import { modelLabel, modelOptions } from "@/lib/test-data";
import { ItemForm } from "../item-form";

export const metadata = { title: "New item" };

export default async function NewItemPage({ searchParams }: PageProps<"/items/new">) {
  await requireUser("editor");
  const sp = await searchParams;
  const parentTag = typeof sp.parent === "string" ? sp.parent.toUpperCase() : null;
  const parent = parentTag ? await getItemByTag(parentTag) : null;
  if (parentTag && !parent) notFound();

  const [cats, locs, models] = await Promise.all([listCategories(), listLocations(), modelOptions()]);
  const initial: Record<string, string> = parent
    ? { status: "in_stock", testResult: "untested", locationId: parent.item.locationId ? String(parent.item.locationId) : "" }
    : { status: "received", testResult: "untested" };

  return (
    <>
      <PageHead title={parent ? "Add a pulled part" : "New item"} sub={parent ? "It gets its own tag and stays linked to the system it came from." : "Every physical thing gets its own tag, photos and history."} />
      <ItemForm
        action={createItemAction}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        models={models.map((m) => ({ id: m.id, label: modelLabel(m) }))}
        locations={locs.map((l) => ({ id: l.id, label: locationLabel(locs, l.id) })).sort((a, b) => a.label.localeCompare(b.label))}
        initial={initial}
        parent={parent ? { tag: parent.item.tag, name: parent.item.name } : null}
        cancelHref={parent ? `/items/${parent.item.tag}` : "/items"}
        submitLabel={parent ? "Add part" : "Add item"}
        withPhotos
      />
    </>
  );
}
