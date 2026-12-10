import Link from "next/link";
import { PlaceArt } from "@/components/place-art";
import { Shelf } from "@/components/shelf";
import { Card, Empty, PageHead } from "@/components/ui";
import { listLocations, locationLabel } from "@/lib/inventory";
import { LOCATION_KIND_LABEL } from "@/lib/labels";
import { isBoxKind } from "@/lib/location-rules";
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
  const places = tops.filter((l) => !isBoxKind(l.kind));
  const looseBoxes = tops.filter((l) => isBoxKind(l.kind));
  const [sections, loose] = await Promise.all([
    Promise.all(places.map(async (t) => ({ t, boxes: await shelfBoxes(all, all.filter((c) => c.parentId === t.id)) }))),
    shelfBoxes(all, looseBoxes),
  ]);
  const parents = all.map((l) => ({ id: l.id, label: locationLabel(all, l.id) })).sort((a, b) => a.label.localeCompare(b.label));

  return (
    <>
      <PageHead title="Locations" sub="Places that stay put, and boxes that can go anywhere." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid content-start gap-5">
          {tops.length === 0 ? (
            <Empty art={<PlaceArt kind="shelving" className="w-24" />} title="No locations yet">
              Add a box and start filling it, or start with a room like Garage and put shelving and boxes inside it.
            </Empty>
          ) : null}
          {sections.map(({ t, boxes }) => (
            <Card
              key={t.id}
              title={
                <Link href={`/locations/${t.code}`} className="inline-flex items-center gap-2 hover:underline">
                  <PlaceArt kind={t.kind} className="w-7" />
                  {t.name}
                </Link>
              }
              aside={`${LOCATION_KIND_LABEL[t.kind]} · ${t.code}`}
            >
              {boxes.length ? (
                <Shelf boxes={boxes} layout={t.layout} columns={t.columns} />
              ) : (
                <p className="text-[14px] text-mute">Nothing inside yet. Open it to add shelves or boxes.</p>
              )}
            </Card>
          ))}
          {loose.length ? (
            <Card title="Boxes not inside anything" aside={`${loose.length}`}>
              <Shelf boxes={loose} layout="loose" columns={4} />
            </Card>
          ) : null}
        </div>
        {hasRole(user.role, "editor") ? (
          <Card title="Add a location" className="h-fit">
            <LocationForm action={createLocationAction} parents={parents} defaultKind="box" submitLabel="Add location" />
          </Card>
        ) : null}
      </div>
    </>
  );
}
