import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, QrCode, ScanLine, Trash2 } from "lucide-react";
import { ItemCard, ItemGrid } from "@/components/item-card";
import { PlaceArt } from "@/components/place-art";
import { Shelf } from "@/components/shelf";
import { Alert, Button, ButtonLink, Card, PageHead } from "@/components/ui";
import { getLocationByCode, listItems, listLocations, locationLabel, locationPath } from "@/lib/inventory";
import { LOCATION_KIND_LABEL, money } from "@/lib/labels";
import { isBoxKind, subtreeIds } from "@/lib/location-rules";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { shelfBoxes } from "@/lib/shelves";
import { createLocationAction, deleteLocationAction, moveLocationAction, reorderLocationAction, updateLocationAction } from "../actions";
import { LocationForm, MoveForm } from "../location-form";

/** What people usually put inside each kind of place. */
const INSIDE_KIND: Record<string, string> = { room: "shelving", shelving: "shelf" };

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
  const inside = new Set(subtreeIds(all, loc.id));
  const byLabel = (ls: typeof all) => ls.map((l) => ({ id: l.id, label: locationLabel(all, l.id) })).sort((a, b) => a.label.localeCompare(b.label));
  const moveTargets = byLabel(all.filter((l) => !inside.has(l.id)));
  const siblings = all.filter((l) => l.parentId === loc.parentId);
  const place = siblings.findIndex((l) => l.id === loc.id);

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
        title={
          <span className="flex items-center gap-3">
            <span className="studio grid h-12 w-16 flex-none place-items-center overflow-hidden rounded-xl">
              {loc.photoId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/photos/${loc.photoId}?s=t`} alt="" className="size-full object-cover" />
              ) : (
                <PlaceArt kind={loc.kind} className="w-14" />
              )}
            </span>
            {loc.name}
          </span>
        }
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
          {loc.photoId || loc.notes ? (
            <Card>
              <div className="flex flex-wrap items-start gap-4">
                {loc.photoId ? (
                  <a href={`/photos/${loc.photoId}`} target="_blank" rel="noreferrer" className="studio block w-full max-w-60 overflow-hidden rounded-xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/photos/${loc.photoId}?s=t`} alt={`Photo of ${loc.name}`} className="w-full object-cover" />
                  </a>
                ) : null}
                {loc.notes ? <p className="min-w-48 flex-1 whitespace-pre-line text-[14px]">{loc.notes}</p> : null}
              </div>
            </Card>
          ) : null}
          {children.length ? (
            <Card title="Inside" aside={`${children.length} ${children.length === 1 ? "place" : "places"}`}>
              <Shelf boxes={boxes} layout={loc.layout} columns={loc.columns} />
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
              <LocationForm action={createLocationAction} parentId={loc.id} defaultKind={INSIDE_KIND[loc.kind] ?? "box"} submitLabel="Add location" />
            </Card>
            <Card title="Edit">
              <LocationForm
                action={updateLocationAction.bind(null, loc.code)}
                initial={{ name: loc.name, kind: loc.kind, layout: loc.layout, columns: loc.columns, notes: loc.notes, photo: loc.photoId }}
                submitLabel="Save"
              />
            </Card>
            <Card title={isBoxKind(loc.kind) ? "Move this box" : "Move"}>
              <MoveForm action={moveLocationAction.bind(null, loc.code)} parents={moveTargets} current={loc.parentId} />
              {siblings.length > 1 ? (
                <div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-[13px] text-mute">
                  <span className="flex-1">
                    Order: {place + 1} of {siblings.length}
                  </span>
                  <form action={reorderLocationAction.bind(null, loc.code, -1)}>
                    <Button variant="ghost" disabled={place === 0} aria-label="Show earlier" title="Show earlier">
                      <ArrowUp className="size-4" aria-hidden />
                    </Button>
                  </form>
                  <form action={reorderLocationAction.bind(null, loc.code, 1)}>
                    <Button variant="ghost" disabled={place === siblings.length - 1} aria-label="Show later" title="Show later">
                      <ArrowDown className="size-4" aria-hidden />
                    </Button>
                  </form>
                </div>
              ) : null}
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
