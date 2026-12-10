import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, QrCode, ShoppingCart, Trash2 } from "lucide-react";
import { Gallery } from "@/components/gallery";
import { Alert, Button, ButtonLink, Card, Pill } from "@/components/ui";
import { listLocations, locationPath } from "@/lib/inventory";
import { MARKETPLACE, money, shortDate } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { getTool } from "@/lib/tools";
import { addToolPhotosAction, deleteToolAction, deleteToolPhotoAction, setToolCoverAction, setToolRetiredAction } from "../actions";

export async function generateMetadata({ params }: PageProps<"/tools/[code]">) {
  return { title: (await params).code.toUpperCase() };
}

export default async function ToolPage({ params, searchParams }: PageProps<"/tools/[code]">) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const code = (await params).code.toUpperCase();
  const sp = await searchParams;
  const found = await getTool(code);
  if (!found) notFound();
  const { tool: t, bought, photos } = found;
  const locs = await listLocations();
  const place = locationPath(locs, t.locationId);

  return (
    <>
      <nav className="mb-1 flex flex-wrap items-center gap-1.5 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/tools" className="hover:text-ink">
          Tools
        </Link>
        <span>
          / <span className="font-mono">{t.code}</span>
        </span>
      </nav>

      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t.name}</h1>
        {t.retiredAt ? <Pill>Retired {shortDate(t.retiredAt)}</Pill> : null}
      </div>
      <div className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-mute">
        <span>
          Cost <b className="font-medium text-ink">{money(t.costCents)}</b>
        </span>
        {t.quantity > 1 ? (
          <span>
            Quantity <b className="font-medium text-ink">{t.quantity}</b>
          </span>
        ) : null}
        {t.brand ? <span className="text-ink">{t.brand}</span> : null}
        {t.serial ? (
          <span>
            S/N <span className="font-mono text-ink">{t.serial}</span>
          </span>
        ) : null}
        <span>Got {shortDate(t.acquiredAt)}</span>
      </div>

      {sp.photoError ? (
        <div className="mb-4">
          <Alert>{String(sp.photoError).slice(0, 200)}</Alert>
        </div>
      ) : null}

      <div className="no-print mb-5 flex flex-wrap gap-2">
        {canEdit ? (
          <>
            <ButtonLink href={`/tools/${t.code}/edit`} variant="secondary">
              <Pencil className="size-4" aria-hidden /> Edit
            </ButtonLink>
            <form action={setToolRetiredAction.bind(null, t.code)}>
              <Button variant="secondary">
                {t.retiredAt ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />} {t.retiredAt ? "Back in use" : "Retire"}
              </Button>
            </form>
          </>
        ) : null}
        <ButtonLink href={`/labels/print?tools=${t.code}`} variant="ghost">
          <QrCode className="size-4" aria-hidden /> Print label
        </ButtonLink>
      </div>

      <div className="mb-4 grid gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Gallery
          photos={photos}
          cover={t.coverPhotoId}
          art="tool"
          canEdit={canEdit}
          onAdd={addToolPhotosAction.bind(null, t.code)}
          onCover={setToolCoverAction.bind(null, t.code)}
          onRemove={deleteToolPhotoAction.bind(null, t.code)}
        />
        <div className="grid content-start gap-4">
          {bought ? (
            <Card>
              <div className="flex items-center gap-3 text-[14px] leading-snug">
                <ShoppingCart className="size-5 flex-none text-mute" aria-hidden />
                <div className="min-w-0">
                  <Link href={`/purchases/${bought.number}`} className="font-medium hover:underline">
                    Bought on {bought.number}
                  </Link>
                  <span className="block text-[13px] text-mute">{[MARKETPLACE[bought.marketplace], bought.seller, shortDate(bought.orderedAt)].filter(Boolean).join(" · ")}</span>
                </div>
              </div>
            </Card>
          ) : null}
          <Card title="Where it lives">
            {place.length ? (
              <p className="text-[14px]">
                {place.map((l, i) => (
                  <span key={l.id}>
                    {i ? " / " : ""}
                    <Link href={`/locations/${l.code}`} className="hover:underline">
                      {l.name}
                    </Link>
                  </span>
                ))}
              </p>
            ) : (
              <p className="text-[14px] text-mute">On the bench. {canEdit ? "Set a location with Edit, or scan it onto a shelf." : ""}</p>
            )}
          </Card>
          <Card title="Notes">{t.notes ? <p className="whitespace-pre-wrap text-[14px]">{t.notes}</p> : <p className="text-[14px] text-mute">No notes.</p>}</Card>
        </div>
      </div>

      {user.role === "owner" && !t.purchaseLineId ? (
        <form action={deleteToolAction.bind(null, t.code)} className="no-print mt-8 border-t border-line pt-4">
          <details>
            <summary className="cursor-pointer text-[13px] text-mute">Delete this tool</summary>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px]">
              <span className="text-mute">Deletes {t.code} and its photos. This can&apos;t be undone.</span>
              <button className="flex min-h-11 items-center gap-2 rounded-xl bg-redbg px-4 font-semibold text-red">
                <Trash2 className="size-4" aria-hidden /> Delete permanently
              </button>
            </div>
          </details>
        </form>
      ) : null}
      {user.role === "owner" && t.purchaseLineId ? <p className="no-print mt-8 border-t border-line pt-4 text-[13px] text-mute">This tool came from a purchase order, so it stays on record. Retire it if it&apos;s gone.</p> : null}
    </>
  );
}
