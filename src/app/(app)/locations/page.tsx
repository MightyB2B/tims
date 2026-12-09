import Link from "next/link";
import { Art } from "@/components/art";
import { Shelf } from "@/components/shelf";
import { Card, Empty, PageHead } from "@/components/ui";
import { listLocations } from "@/lib/inventory";
import { LOCATION_KIND_LABEL } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { shelfBoxes } from "@/lib/shelves";
import { createLocationAction } from "./actions";
import { LocationForm } from "./location-form";

export const metadata = { title: "Locations" };

export default async function LocationsPage() {
  const user = await requireUser();
  const all = await listLocations();
  const tops = all.filter((l) => !l.parentId);
  const sections = await Promise.all(
    tops.map(async (t) => ({ t, boxes: await shelfBoxes(all, all.filter((c) => c.parentId === t.id)) })),
  );

  return (
    <>
      <PageHead title="Locations" sub="Rooms, shelves, bins and boxes, drawn the way they stand." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid content-start gap-5">
          {sections.length === 0 ? (
            <Empty art={<Art kind="box" className="w-24" />} title="No locations yet">
              Start with a room, like Garage. Then add shelves inside it, and bins inside those.
            </Empty>
          ) : null}
          {sections.map(({ t, boxes }) => (
            <Card
              key={t.id}
              title={
                <Link href={`/locations/${t.code}`} className="hover:underline">
                  {t.name}
                </Link>
              }
              aside={`${LOCATION_KIND_LABEL[t.kind]} · ${t.code}`}
            >
              {boxes.length ? <Shelf boxes={boxes} columns={t.columns} /> : <p className="text-[14px] text-mute">Nothing inside yet. Open it to add shelves or bins.</p>}
            </Card>
          ))}
        </div>
        {hasRole(user.role, "editor") ? (
          <Card title="Add a room or area" className="h-fit">
            <LocationForm action={createLocationAction} submitLabel="Add location" />
          </Card>
        ) : null}
      </div>
    </>
  );
}
