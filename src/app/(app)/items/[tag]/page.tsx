import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardCheck, Library, Pencil, Plus, QrCode, Scissors, ShoppingCart, Trash2 } from "lucide-react";
import { Art } from "@/components/art";
import { ItemCard, ItemGrid } from "@/components/item-card";
import { Alert, ButtonLink, Card, Pill } from "@/components/ui";
import { ancestors, childCounts, getItemByTag, inheritedEvents, itemEvents, itemPhotos, listItems, listLocations, locationPath } from "@/lib/inventory";
import { dateTime, MARKETPLACE, money, PART_COLORS, shortDate, STATUS, TEST } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { addPhotosAction, deleteItemAction, deletePhotoAction, setCoverAction, setStatusAction } from "../actions";
import { Gallery } from "@/components/gallery";
import { purchaseOfLine } from "@/lib/purchasing";
import { getModel, itemRuns, modelLabel, openRun } from "@/lib/test-data";
import { runCounts } from "@/lib/testing";
import { familyRollup } from "@/lib/sales";
import { itemProfit } from "@/lib/selling";
import { undoSaleAction } from "./sell-actions";
import { SellForms } from "./selling";

export async function generateMetadata({ params }: PageProps<"/items/[tag]">) {
  const { tag } = await params;
  return { title: tag.toUpperCase() };
}

const JOURNEY = [
  { label: "Bought", statuses: ["ordered", "in_transit"] },
  { label: "Received", statuses: ["received"] },
  { label: "Tested", statuses: ["testing"] },
  { label: "Stocked", statuses: ["in_stock", "for_parts", "listed"] },
  { label: "Done", statuses: ["parted_out", "sold", "scrapped", "used"] },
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
  const [runs, open, linkedModel, inherited] = await Promise.all([itemRuns(it.id, 1), openRun(it.id), it.modelId ? getModel(it.modelId) : null, inheritedEvents(chain, new Date(it.createdAt))]);
  const lastRun = runs.find((r) => r.finishedAt) ?? null;
  const lastCounts = lastRun ? runCounts(lastRun.steps) : null;
  const partedOut = typeof sp.partedOut === "string" ? sp.partedOut.split(",").filter(Boolean).slice(0, 200) : [];
  const canPartOut = !["parted_out", "sold", "scrapped", "used"].includes(it.status);
  const family = children.length ? familyRollup(it.id) : null;
  const profit = itemProfit(it);
  const canSell = !["parted_out", "scrapped", "ordered", "in_transit", "used"].includes(it.status);
  const today = new Date().toISOString().slice(0, 10);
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
        {it.repairPart ? <Pill>Repair part</Pill> : null}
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

      {partedOut.length ? (
        <div className="mb-4">
          <Alert tone="ok">
            Parted out into {partedOut.length} part{partedOut.length === 1 ? "" : "s"}.{" "}
            <Link href={`/labels/print?items=${partedOut.join(",")}`} className="font-semibold underline-offset-2 hover:underline">
              Print their labels
            </Link>
          </Alert>
        </div>
      ) : null}
      {sp.tested ? (
        <div className="mb-4">
          <Alert tone="ok">Test saved.</Alert>
        </div>
      ) : null}
      {sp.photoError ? <div className="mb-4"><Alert>{String(sp.photoError).slice(0, 200)}</Alert></div> : null}
      {sp.deleteError ? <div className="mb-4"><Alert>Items with pulled parts can&apos;t be deleted. Remove or re-home the parts first.</Alert></div> : null}

      <div className="no-print mb-5 flex flex-wrap gap-2">
        {canEdit ? (
          <>
            <ButtonLink href={`/items/${it.tag}/edit`} variant="secondary">
              <Pencil className="size-4" aria-hidden /> Edit
            </ButtonLink>
            <ButtonLink href={`/items/${it.tag}/test`} variant="secondary">
              <ClipboardCheck className="size-4" aria-hidden /> {open ? "Resume test" : "Test"}
            </ButtonLink>
            {canPartOut ? (
              <ButtonLink href={`/items/${it.tag}/part-out`} variant="secondary">
                <Scissors className="size-4" aria-hidden /> Part out
              </ButtonLink>
            ) : null}
            <ButtonLink href={`/items/new?parent=${it.tag}`} variant="ghost">
              <Plus className="size-4" aria-hidden /> Add pulled part
            </ButtonLink>
            {it.status !== "used" ? (
            <form action={setStatusAction.bind(null, it.tag)} className="flex gap-2">
              <select name="status" defaultValue={it.status} aria-label="Status" className="h-11 rounded-lg border border-line bg-bg px-3 text-[14px]">
                {Object.entries(STATUS).filter(([k]) => k !== "used").map(([k, s]) => (
                  <option key={k} value={k}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button className="min-h-11 rounded-xl border border-line px-3 text-[14px] font-medium hover:bg-panel">Set</button>
            </form>
            ) : null}
          </>
        ) : null}
        <ButtonLink href={`/labels/print?items=${it.tag}`} variant="ghost">
          <QrCode className="size-4" aria-hidden /> Print label
        </ButtonLink>
      </div>

      <div className="mb-4 grid gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Gallery
          photos={photos.map((p) => p.id)}
          cover={it.coverPhotoId}
          art={row.art}
          canEdit={canEdit}
          onAdd={addPhotosAction.bind(null, it.tag)}
          onCover={setCoverAction.bind(null, it.tag)}
          onRemove={deletePhotoAction.bind(null, it.tag)}
        />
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
            {open ? (
              <p className="text-[14px] text-mute">
                A test is in progress: {open.steps.filter((s) => s.result).length} of {open.steps.length} steps done.{" "}
                {canEdit ? (
                  <Link href={`/items/${it.tag}/test`} className="font-medium text-ink underline-offset-2 hover:underline">
                    Resume it
                  </Link>
                ) : null}
              </p>
            ) : lastRun && lastCounts ? (
              <div className="grid gap-2 text-[14px]">
                {/* One segment per step, coloured by its answer. */}
                <div className="flex gap-0.5" role="img" aria-label={`${lastCounts.pass} passed, ${lastCounts.fail} failed, ${lastCounts.skip} skipped`}>
                  {lastRun.steps.map((s, i) => (
                    <i key={i} title={s.q} className={`h-2 flex-1 rounded-full ${s.result === "pass" ? "bg-acc" : s.result === "fail" ? "bg-red" : "bg-line"}`} />
                  ))}
                </div>
                <p className="text-mute">
                  {lastRun.templateName ?? "Checklist"} · {lastCounts.pass} passed, {lastCounts.fail} failed{lastCounts.skip ? `, ${lastCounts.skip} skipped` : ""} · {shortDate(lastRun.finishedAt!)}
                </p>
                {lastRun.steps.some((s) => s.result === "fail") ? (
                  <ul className="grid gap-0.5 text-[13px]">
                    {lastRun.steps
                      .filter((s) => s.result === "fail")
                      .slice(0, 5)
                      .map((s, i) => (
                        <li key={i} className="text-red">
                          Failed: {s.q}
                          {s.note ? <span className="text-mute"> ({s.note})</span> : null}
                        </li>
                      ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <p className="text-[14px] text-mute">{it.testResult === "untested" ? "Not tested yet." : `Marked ${tr?.label.toLowerCase()} without a checklist.`}</p>
            )}
          </Card>
          {it.status === "sold" && it.soldCents !== null ? (
            <Card title="Sold" aside={it.soldAt ? shortDate(it.soldAt) : undefined}>
              <div className="grid gap-2 text-[14px]">
                <p>
                  <b className="font-semibold">{money(it.soldCents)}</b>
                  {it.soldOn ? <span className="text-mute"> on {MARKETPLACE[it.soldOn] ?? it.soldOn}</span> : null}
                </p>
                {/* Where the sale price went: cost, fees, postage, and what's left over. */}
                <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-panel" role="img" aria-label={`Cost ${money(it.costCents)}, fees ${money(it.saleFeesCents ?? 0)}, postage ${money(it.postageCents ?? 0)}, ${profit !== null && profit < 0 ? "loss" : "profit"} ${money(Math.abs(profit ?? 0))}`}>
                  {[
                    { v: it.costCents, c: "bg-mute/60" },
                    { v: it.saleFeesCents ?? 0, c: "bg-mute/35" },
                    { v: it.postageCents ?? 0, c: "bg-mute/20" },
                    { v: Math.max(0, profit ?? 0), c: "bg-acc" },
                  ]
                    .filter((x) => x.v > 0)
                    .map((x, i) => (
                      <i key={i} className={`block ${x.c}`} style={{ flexGrow: x.v }} />
                    ))}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[13px] text-mute">
                  <dt>Cost</dt>
                  <dd className="text-right tabular-nums">{money(it.costCents)}</dd>
                  <dt>Fees and postage</dt>
                  <dd className="text-right tabular-nums">{money((it.saleFeesCents ?? 0) + (it.postageCents ?? 0))}</dd>
                  <dt className="font-medium text-ink">{profit !== null && profit < 0 ? "Loss" : "Profit"}</dt>
                  <dd className={`text-right font-semibold tabular-nums ${profit !== null && profit < 0 ? "text-red" : "text-acc"}`}>{money(Math.abs(profit ?? 0))}</dd>
                </dl>
                {canEdit ? (
                  <form action={undoSaleAction.bind(null, it.tag)}>
                    <details>
                      <summary className="cursor-pointer text-[13px] text-mute">Undo this sale</summary>
                      <button className="mt-2 min-h-11 rounded-lg border border-line px-3 text-[14px] font-medium hover:bg-panel">Undo sale</button>
                    </details>
                  </form>
                ) : null}
              </div>
            </Card>
          ) : canSell && (canEdit || it.listingUrl) ? (
            <Card title="Selling" aside={it.askingCents !== null ? `asking ${money(it.askingCents)}` : undefined}>
              {it.listingUrl ? (
                <p className="mb-3 text-[14px]">
                  <a href={it.listingUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-medium hover:underline">
                    {(() => {
                      try {
                        return new URL(it.listingUrl).hostname;
                      } catch {
                        return "Listing";
                      }
                    })()}
                  </a>
                  {it.askingCents !== null && it.costCents ? <span className="text-mute"> · {money(it.askingCents - it.costCents)} over cost if it sells at asking</span> : null}
                </p>
              ) : null}
              {canEdit ? <SellForms tag={it.tag} listingUrl={it.listingUrl} askingCents={it.askingCents} status={it.status} today={today} /> : null}
            </Card>
          ) : null}
          {linkedModel ? (
            <Card>
              <div className="flex items-center gap-3 text-[14px] leading-snug">
                <Library className="size-5 flex-none text-mute" aria-hidden />
                <div className="min-w-0">
                  {canEdit ? (
                    <Link href={`/models/${linkedModel.id}`} className="font-medium hover:underline">
                      {modelLabel(linkedModel)}
                    </Link>
                  ) : (
                    <span className="font-medium">{modelLabel(linkedModel)}</span>
                  )}
                  <span className="block text-[13px] text-mute">Model · {linkedModel.parts.length ? `${linkedModel.parts.length} parts to pull` : "no part list"}</span>
                </div>
              </div>
            </Card>
          ) : null}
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
        {family && (family.sold || family.writtenOffCents) ? (
          <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-mute">
            <span>
              {family.sold} part{family.sold === 1 ? "" : "s"} sold for <b className="font-medium text-ink">{money(family.revenueCents)}</b>
            </span>
            <span>
              {family.profitCents < 0 ? "Loss" : "Profit"} so far <b className={`font-semibold ${family.profitCents < 0 ? "text-red" : "text-acc"}`}>{money(Math.abs(family.profitCents))}</b>
            </span>
            <span>{money(family.inStockCents)} still in stock</span>
          </p>
        ) : null}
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
            Boards, drives, modules and ICs each get their own tag and stay linked here.{" "}
            {canEdit && canPartOut ? (
              <Link href={`/items/${it.tag}/part-out`} className="font-medium text-ink underline-offset-2 hover:underline">
                Part it out
              </Link>
            ) : null}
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
            {/* Before it was pulled, this part shared its parent's history. */}
            {inherited.map((e) => (
              <li key={`i${e.id}`} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 text-mute">
                <time className="whitespace-nowrap text-[13px]">{dateTime(e.at)}</time>
                <span>
                  {e.message}{" "}
                  <Link href={`/items/${e.from}`} className="font-mono text-[12px] hover:text-ink">
                    on {e.from}
                  </Link>
                </span>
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
