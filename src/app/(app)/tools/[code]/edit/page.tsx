import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { listLocations, locationLabel } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { getTool } from "@/lib/tools";
import { updateToolAction } from "../../actions";
import { ToolForm } from "../../tool-form";

export async function generateMetadata({ params }: PageProps<"/tools/[code]/edit">) {
  return { title: `Edit ${(await params).code.toUpperCase()}` };
}

export default async function EditToolPage({ params }: PageProps<"/tools/[code]/edit">) {
  await requireUser("editor");
  const code = (await params).code.toUpperCase();
  const found = await getTool(code);
  if (!found) notFound();
  const t = found.tool;
  const locs = await listLocations();
  return (
    <>
      <PageHead title={`Edit ${t.name}`} sub={<span className="font-mono">{t.code}</span>} />
      <ToolForm
        action={updateToolAction.bind(null, t.code)}
        locations={locs.map((l) => ({ id: l.id, label: locationLabel(locs, l.id) })).sort((a, b) => a.label.localeCompare(b.label))}
        initial={{
          name: t.name,
          brand: t.brand ?? "",
          serial: t.serial ?? "",
          notes: t.notes ?? "",
          cost: (t.costCents / 100).toFixed(2),
          acquiredAt: new Date(t.acquiredAt).toISOString().slice(0, 10),
          quantity: String(t.quantity),
          locationId: t.locationId ? String(t.locationId) : "",
        }}
        cancelHref={`/tools/${t.code}`}
        submitLabel="Save changes"
        fromPurchase={found.bought?.number ?? null}
      />
    </>
  );
}
