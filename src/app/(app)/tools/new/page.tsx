import { PageHead } from "@/components/ui";
import { listLocations, locationLabel } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { createToolAction } from "../actions";
import { ToolForm } from "../tool-form";

export const metadata = { title: "New tool" };

export default async function NewToolPage() {
  await requireUser("editor");
  const locs = await listLocations();
  return (
    <>
      <PageHead title="New tool" sub="For a tool you already have. Tools you buy from now on can come in through a purchase order." />
      <ToolForm
        action={createToolAction}
        locations={locs.map((l) => ({ id: l.id, label: locationLabel(locs, l.id) })).sort((a, b) => a.label.localeCompare(b.label))}
        initial={{ acquiredAt: new Date().toISOString().slice(0, 10), quantity: "1" }}
        cancelHref="/tools"
        submitLabel="Add tool"
        withPhotos
      />
    </>
  );
}
