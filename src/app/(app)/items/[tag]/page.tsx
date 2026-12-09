import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Plus, QrCode, ShoppingCart, Trash2 } from "lucide-react";
import { Art } from "@/components/art";
import { ItemCard, ItemGrid } from "@/components/item-card";
import { Alert, ButtonLink, Card, Pill } from "@/components/ui";
import { ancestors, childCounts, getItemByTag, itemEvents, itemPhotos, listItems, listLocations, locationPath } from "@/lib/inventory";
import { dateTime, MARKETPLACE, money, PART_COLORS, shortDate, STATUS, TEST } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { deleteItemAction, setStatusAction } from "../actions";
import { Gallery } from "./gallery";
import { purchaseOfLine } from "@/lib/purchasing";

export async function generateMetadata({ params }: PageProps<"/items/[tag]">) {
  const { tag } = await params;
  return { title: tag.toUpperCase() };
}

const JOURNEY = [
  { label: "Bought", statuses: ["ordered", "in_transit"] },
  { label: "Received", statuses: ["received"] },
  { label: "Tested", statuses: ["testing"] },
  { label: "Stocked", statuses: ["in_stock", "for_parts", "listed"] },
  { label: "Done", statuses: ["parted_out", "sold", "scrapped"] },
];

export default async function ItemPage({ params, searchParams }: PageProps<"/items/[tag]">) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const { tag: rawTag } = await params;
  const sp = await searchParams;
  const row = await getItemByTag(rawTag.toUpperCase());
  if (!row) notFound();
  const it = row.item;

  const [photos, events, children, chain, locs] = await Promise.all([itemPhotos(it.id), itemEvents(it.id), listItems({ parentId: it.id }), ancestors(it.parentId), listLocations()]);
  const grand = await childCounts(children.map((c) => c.id));
  const bought = it.purchaseLineId ? await purchaseOfLine(it.purchaseLineId) : null;
  const locPath = locationPath(locs, it.locationId);
  const st = STATUS[it.status];
  const tr = TEST[it.testResult];
  const step = JOURNEY.findIndex((j) => j.statuses.includes(it.status));
  const childTotal = children.reduce((s, c) => s + c.costCents, 0);

  return (
    <>
      <nav className="mb-1 flex flex-wrap items-center gap-1.5 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/items" className="hover:text-ink">
          Items
        </Link>
        {row.categoryName ? <span>/ {row.categoryName}</span> : null}
        {chain.map((a) => (
          <span key={a.id}>
            /{" "}
            <Link href={`/items/${a.tag}`} className="hover:text-ink">
              {a.name}
            </Link>
          </span>
        ))}
        <span>
          / <span className="font-mono">{it.tag}</span>
        </span>
      </nav>

      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{it.name}</h1>
        {st ? <Pill tone={st.tone}>{st.label}</Pill> : null}
        {tr && it.testResult !== "untested" ? <Pill tone={tr.tone}>{tr.label}</Pill> : null}
        {it.grade ? <Pill>Grade {it.grade}</Pill> : null}
      </div>
      <div className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-mute">
        <span>
          Cost <b className="font-medium text-ink">{money(it.costCents)}</b>
        </span>
        {it.quantity > 1 ? (
          <span>
            Quantity <b className="font-medium text-ink">{it.quantity}</b>
          </span>
        ) : null}
        {[it.brand, it.model].some(Boolean) ? <span className="text-ink">{[it.brand, it.model].filter(Boolean).join(" ")}</span> : null}
        {it.partNumber ? <span className="font-mono text-ink">{it.partNumber}</span> : null}
        {it.serial ? <span>S/N <span className="font-mono text-ink">{it.serial}</span></span> : null}
        <span>Added {shortDate(it.createdAt)}</span>
      </div>

      {sp.photoError ? <div className="mb-4"><Alert>{String(sp.photoError).slice(0, 200)}</Alert></div> : null}
      {sp.deleteError ? <div className="mb-4"><Alert>Items with pulled parts can&apos;t be deleted. Remove or re-home the parts first.</Alert></div> : null}

      <div className="no-print mb-5 flex flex-wrap gap-2">
        {canEdit ? (
          <>
            <ButtonLink href={`/items/${it.tag}/edit`} variant="secondary">
              <Pencil className="size-4" aria-hidden /> Edit
            </ButtonLink>
            <ButtonLink href={`/items/new?parent=${it.tag}`} variant="secondary">
              <Plus className="size-4" aria-hidden /> Add pulled part
            </ButtonLink>
            <form action={setStatusAction.bind(null, it.tag)} className="flex gap-2">
              <select name="status" defaultValue={it.status} aria-label="Status" className="min-h-11 rounded-xl border border-line bg-bg px-3 text-[14px]">
                {Object.entries(STATUS).map(([k, s]) => (
                  <option key={k} value={k}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button className="min-h-11 rounded-xl border border-line px-3 text-[14px] font-medium hover:bg-panel">Set</button>
            </form>
          </>
        ) : null}
        <ButtonLink href={`/labels/print?items=${it.tag}`} variant="ghost">
          <QrCode className="size-4" aria-hidden /> Print label
        </ButtonLink>
      </div>

      <div className="mb-4 grid gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Gallery tag={it.tag} photos={photos.map((p) => p.id)} cover={it.coverPhotoId} art={row.art} canEdit={canEdit} />
        <div className="grid content-start gap-4">
          <Card title="Journey" aside={step >= 0 ? JOURNEY[step].label : undefined}>
            <div className="mb-1.5 flex gap-1">
              {JOURNEY.map((j, i) => (
                <i key={j.label} className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-mute" : i === step ? (st?.tone === "bad" ? "bg-red" : st?.tone === "tst" ? "bg-amb" : st?.tone === "ok" ? "bg-acc" : "bg-mute") : "bg-line"}`} />
              ))}
            </div>
            <div className="flex justify-between gap-1 text-[12px] text-mute">
              {JOURNEY.map((j) => (
                <span key={j.label}>{j.label}</span>
              ))}
            </div>
          </Card>
          {bought ? (
            <Card>
              <div className="flex items-center gap-3 text-[14px] leading-snug">
                <ShoppingCart className="size-5 flex-none text-mute" aria-hidden />
                <div className="min-w-0">
                  <Link href={`/purchases/${bought.number}`} className="font-medium hover:underline">
                    Bought on {bought.number}
                  </Link>
                  <span className="block text-[13px] text-mute">
                    {[MARKETPLACE[bought.marketplace], bought.seller, shortDate(bought.orderedAt)].filter(Boolean).join(" · ")}
                  </span>
                </div>
              </div>
            </Card>
          ) : null}
          <Card title="Test result" aside={tr?.label}>
            <p className="text-[14px] text-mute">
              {it.testResult === "untested" ? "Not tested yet. Test checklists and the bench view arrive in Phase 3; for now, set the result when you edit." : `Marked ${tr?.label.toLowerCase()}.`}
            </p>
          </Card>
          <Card>
            <div className="flex items-center gap-3">
              <span className="studio grid h-11 w-14 flex-none place-items-center rounded-lg border border-line">
                <Art kind="box" className="w-9" />
              </span>
              <div className="min-w-0 text-[14px] leading-snug">
                {locPath.length ? (
                  <Link href={`/locations/${locPath[locPath.length - 1].code}`} className="font-medium hover:underline">
                    {locPath.map((l) => l.name).join(" › ")}
                  </Link>
                ) : (
                  <span className="font-medium">Not stored yet</span>
                )}
                <span className="block text-[13px] text-mute">{locPath.length ? `Label ${locPath[locPath.length - 1].code}` : canEdit ? "Edit the item to give it a place." : ""}</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card
        className="mb-4"
        title={children.length ? `Parts pulled · ${children.length}` : "Parts pulled"}
        aside={children.length ? `${money(childTotal)} of ${money(it.costCents)} allocated` : undefined}
      >
        {children.length ? (
          <>
            <div className="mb-3 flex h-3 gap-0.5 overflow-hidden rounded-full bg-panel">
              {children.map((c, i) => (
                <i key={c.id} title={`${c.name}: ${money(c.costCents)}`} className="block" style={{ flexGrow: Math.max(c.costCents, 1), background: PART_COLORS[i % PART_COLORS.length] }} />
              ))}
            </div>
            <ItemGrid>
              {children.map((c, i) => (
                <ItemCard key={c.id} it={c} accent={PART_COLORS[i % PART_COLORS.length]} badge={grand.get(c.id) ? `+${grand.get(c.id)} part${grand.get(c.id)! > 1 ? "s" : ""}` : undefined} />
              ))}
              {canEdit ? (
                <Link href={`/items/new?parent=${it.tag}`} className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-line text-[14px] text-mute hover:text-ink">
                  <span className="grid justify-items-center gap-1">
                    <Plus className="size-5" aria-hidden /> Add part
                  </span>
                </Link>
              ) : null}
            </ItemGrid>
          </>
        ) : (
          <p className="text-[14px] text-mute">
            Nothing pulled from this yet.{" "}
            {canEdit ? (
              <Link href={`/items/new?parent=${it.tag}`} className="font-medium text-ink underline-offset-2 hover:underline">
                Add a pulled part
              </Link>
            ) : null}{" "}
            Boards, drives, modules and ICs each get their own tag and stay linked here. The guided part-out wizard comes in Phase 3.
          </p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Timeline">
          <ul className="grid gap-2 text-[14px]">
            {events.map((e) => (
              <li key={e.id} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
                <time className="whitespace-nowrap text-[13px] text-mute">{dateTime(e.at)}</time>
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Notes">
          {it.notes ? <p className="whitespace-pre-wrap text-[14px]">{it.notes}</p> : <p className="text-[14px] text-mute">No notes.</p>}
        </Card>
      </div>

      {user.role === "owner" ? (
        <form action={deleteItemAction.bind(null, it.tag)} className="no-print mt-8 border-t border-line pt-4">
          <details>
            <summary className="cursor-pointer text-[13px] text-mute">Delete this item</summary>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px]">
              <span className="text-mute">Deletes {it.tag}, its photos and history. This can&apos;t be undone.</span>
              <button className="flex min-h-11 items-center gap-2 rounded-xl bg-redbg px-4 font-semibold text-red">
                <Trash2 className="size-4" aria-hidden /> Delete permanently
              </button>
            </div>
          </details>
        </form>
      ) : null}
    </>
  );
}
