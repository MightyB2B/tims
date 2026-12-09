import Link from "next/link";
import { notFound } from "next/navigation";
import { QrCode, ScanLine, Trash2 } from "lucide-react";
import { ItemCard, ItemGrid } from "@/components/item-card";
import { Shelf } from "@/components/shelf";
import { Alert, ButtonLink, Card, PageHead } from "@/components/ui";
import { getLocationByCode, listItems, listLocations, locationPath } from "@/lib/inventory";
import { LOCATION_KIND_LABEL, money } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { shelfBoxes } from "@/lib/shelves";
import { createLocationAction, deleteLocationAction, updateLocationAction } from "../actions";
import { LocationForm } from "../location-form";

export async function generateMetadata({ params }: PageProps<"/locations/[code]">) {
  return { title: (await params).code };
}

export default async function LocationPage({ params, searchParams }: PageProps<"/locations/[code]">) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const { code } = await params;
  const loc = await getLocationByCode(code.toUpperCase());
  if (!loc) notFound();
  const sp = await searchParams;
  const all = await listLocations();
  const path = locationPath(all, loc.id);
  const children = all.filter((l) => l.parentId === loc.id);
  const [boxes, here] = await Promise.all([shelfBoxes(all, children), listItems({ locationId: loc.id })]);
  const value = here.reduce((s, i) => s + i.costCents, 0);

  return (
    <>
      <nav className="mb-1 flex flex-wrap gap-1.5 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/locations" className="hover:text-ink">
          Locations
        </Link>
        {path.slice(0, -1).map((p) => (
          <span key={p.id}>
            /{" "}
            <Link href={`/locations/${p.code}`} className="hover:text-ink">
              {p.name}
            </Link>
          </span>
        ))}
      </nav>
      <PageHead
        title={loc.name}
        sub={`${LOCATION_KIND_LABEL[loc.kind]} · ${loc.code} · ${here.length} item${here.length === 1 ? "" : "s"} here · ${money(value)} at cost`}
        actions={
          <>
            {canEdit ? (
              <ButtonLink href={`/scan?into=${loc.code}`}>
                <ScanLine className="size-4" aria-hidden /> Scan items in
              </ButtonLink>
            ) : null}
            <ButtonLink href={`/labels/print?locations=${loc.code}`} variant="secondary">
              <QrCode className="size-4" aria-hidden /> Print label
            </ButtonLink>
          </>
        }
      />
      {sp.deleteError ? (
        <div className="mb-4">
          <Alert>Only empty locations with nothing inside them can be deleted.</Alert>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid content-start gap-5">
          {children.length ? (
            <Card title="Inside" aside={`${children.length} ${children.length === 1 ? "place" : "places"}`}>
              <Shelf boxes={boxes} columns={loc.columns} />
            </Card>
          ) : null}
          <Card title="Stored here" aside={here.length ? money(value) : undefined}>
            {here.length ? (
              <ItemGrid>
                {here.map((it) => (
                  <ItemCard key={it.id} it={it} />
                ))}
              </ItemGrid>
            ) : (
              <p className="text-[14px] text-mute">Nothing stored directly here. To put an item here, edit the item and choose this location.</p>
            )}
          </Card>
        </div>
        {canEdit ? (
          <div className="grid content-start gap-4">
            <Card title={`Add inside ${loc.name}`}>
              <LocationForm action={createLocationAction} parentId={loc.id} submitLabel="Add location" />
            </Card>
            <Card title="Edit">
              <LocationForm action={updateLocationAction.bind(null, loc.code)} initial={{ name: loc.name, kind: loc.kind, columns: loc.columns }} submitLabel="Save" />
            </Card>
            {user.role === "owner" ? (
              <form action={deleteLocationAction.bind(null, loc.code)}>
                <details>
                  <summary className="cursor-pointer text-[13px] text-mute">Delete this location</summary>
                  <button className="mt-2 flex min-h-11 items-center gap-2 rounded-xl bg-redbg px-4 text-[14px] font-semibold text-red">
                    <Trash2 className="size-4" aria-hidden /> Delete {loc.code}
                  </button>
                </details>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
