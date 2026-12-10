import Link from "next/link";
import { notFound } from "next/navigation";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { repairTicket } from "@/db/schema";
import { ExternalLink, PackageCheck, Pencil, Printer, RefreshCw, Trash2, Wrench } from "lucide-react";
import { Art } from "@/components/art";
import { ItemCard, ItemGrid } from "@/components/item-card";
import { Alert, Button, ButtonLink, Card, Pill } from "@/components/ui";
import { carrierConfigured } from "@/lib/carriers/client";
import { CARRIER_LABEL, carrierTrackingUrl, type Carrier } from "@/lib/carriers/detect";
import { dateTime, LINE_KIND, MARKETPLACE, money, PART_COLORS, PO_STATUS, shortDate, SHIP_STATUS } from "@/lib/labels";
import { unitLandedCosts } from "@/lib/landed-cost";
import { getPurchase, parseEvents } from "@/lib/purchasing";
import { purchaseRollup } from "@/lib/sales";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { TAG_RE, TOOL_RE } from "@/lib/inventory";
import { ToolCard } from "@/components/tool-card";
import { cancelPurchaseAction, checkShipmentAction, deletePurchaseAction, setShipmentStatusAction } from "../actions";

export async function generateMetadata({ params }: PageProps<"/purchases/[number]">) {
  return { title: (await params).number.toUpperCase() };
}

export default async function PurchasePage({ params, searchParams }: PageProps<"/purchases/[number]">) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const number = (await params).number.toUpperCase();
  const sp = await searchParams;
  const p = await getPurchase(number);
  if (!p) notFound();
  const ticketIds = [...new Set(p.lines.map((l) => l.line.ticketId).filter((x): x is number => x !== null))];
  const ticketCodes = new Map((ticketIds.length ? await db.select({ id: repairTicket.id, code: repairTicket.code }).from(repairTicket).where(inArray(repairTicket.id, ticketIds)) : []).map((t) => [t.id, t.code]));
  const { po, lines, shipments, items, tools } = p;
  const roll = items.length ? await purchaseRollup(po.id) : null;

  const goods = lines.reduce((s, l) => s + l.line.unitPriceCents * l.line.qty, 0);
  const total = goods + po.shippingCents + po.feesCents + po.taxCents;
  const units = lines.reduce((s, l) => s + l.line.qty, 0);
  const got = lines.reduce((s, l) => s + l.line.receivedQty, 0);
  const st = PO_STATUS[po.status];
  const open = po.status !== "received" && po.status !== "cancelled";
  const received = typeof sp.received === "string" ? sp.received.split(",").filter((t) => TAG_RE.test(t)) : [];
  const receivedTools = typeof sp.tools === "string" ? sp.tools.split(",").filter((t) => TOOL_RE.test(t)) : [];
  const receivedSupplies = typeof sp.supplies === "string" ? Math.max(0, Math.min(100000, Number(sp.supplies) || 0)) : 0;
  const receivedParts = new Set(items.filter((i) => i.repairPart).map((i) => i.tag));
  const toTest = received.filter((t) => !receivedParts.has(t)).length;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 200) : null;

  const parts = [
    { label: "Items", cents: goods, color: PART_COLORS[0] },
    { label: "Shipping", cents: po.shippingCents, color: PART_COLORS[1] },
    { label: "Fees", cents: po.feesCents, color: PART_COLORS[2] },
    { label: "Tax", cents: po.taxCents, color: PART_COLORS[3] },
  ].filter((x) => x.cents > 0);

  return (
    <>
      <nav className="mb-1 flex flex-wrap items-center gap-1.5 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/purchases" className="hover:text-ink">
          Purchases
        </Link>
        <span>
          / <span className="font-mono">{po.number}</span>
        </span>
      </nav>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">
            {MARKETPLACE[po.marketplace]}
            {po.seller ? <span className="font-normal text-mute"> · {po.seller}</span> : null}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-mute">
            <span className="font-mono">{po.number}</span>
            {st ? <Pill tone={st.tone}>{st.label}</Pill> : null}
            <span>Ordered {shortDate(po.orderedAt)}</span>
            <span>
              · {got} of {units} received
            </span>
          </p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            {open ? (
              <ButtonLink href={`/purchases/${po.number}/receive`}>
                <PackageCheck className="size-4" aria-hidden /> Receive
              </ButtonLink>
            ) : null}
            <ButtonLink href={`/purchases/${po.number}/edit`} variant="secondary">
              <Pencil className="size-4" aria-hidden /> Edit
            </ButtonLink>
          </div>
        ) : null}
      </div>

      {received.length || receivedTools.length || receivedSupplies ? (
        <div className="mb-4">
          <Alert tone="ok">
            Received{" "}
            {[
              received.length ? `${received.length} ${received.length === 1 ? "item" : "items"}` : null,
              receivedTools.length ? `${receivedTools.length} ${receivedTools.length === 1 ? "tool" : "tools"}` : null,
              receivedSupplies ? `${receivedSupplies} ${receivedSupplies === 1 ? "supply" : "supplies"}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
            .{toTest ? <> {toTest === received.length ? (toTest === 1 ? "It's" : "They're") : `${toTest} of them ${toTest === 1 ? "is" : "are"}`} in the testing queue.</> : null}{" "}
            {received.length || receivedTools.length ? (
              <Link href={`/labels/print?${new URLSearchParams({ ...(received.length ? { items: received.join(",") } : {}), ...(receivedTools.length ? { tools: receivedTools.join(",") } : {}) })}`} className="inline-flex items-center gap-1 font-semibold underline">
                <Printer className="size-3.5" aria-hidden /> Print their labels
              </Link>
            ) : null}
          </Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <Card title="What you bought" aside={`${lines.length} ${lines.length === 1 ? "line" : "lines"}`}>
            <ul className="grid gap-3">
              {lines.map(({ line, art, categoryName }) => {
                const each = unitLandedCosts(line, line.allocatedCents);
                const avg = each.length ? Math.round(each.reduce((a, b) => a + b, 0) / each.length) : 0;
                const pct = line.qty ? Math.round((line.receivedQty / line.qty) * 100) : 0;
                return (
                  <li key={line.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3">
                    <div className="studio grid aspect-square place-items-center rounded-xl">
                      <Art kind={line.kind === "tool" ? "tool" : art} className="w-[70%]" />
                    </div>
                    <div className="min-w-0">
                      <b className="block truncate text-[14px] font-medium">{line.description}</b>
                      <span className="block text-[12.5px] text-mute">
                        {line.kind !== "stock" ? <>{LINE_KIND[line.kind]?.label} · </> : null}
                        {line.ticketId && ticketCodes.has(line.ticketId) ? (
                          <>
                            for{" "}
                            <Link href={`/store/tickets/${ticketCodes.get(line.ticketId)}`} className="font-mono hover:underline">
                              {ticketCodes.get(line.ticketId)}
                            </Link>{" "}
                            ·{" "}
                          </>
                        ) : null}
                        {line.qty} × {money(line.unitPriceCents)}
                        {categoryName ? ` · ${categoryName}` : ""}
                      </span>
                      <div className="mt-1.5 flex items-center gap-2 text-[12px] text-mute">
                        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-panel" role="img" aria-label={`${line.receivedQty} of ${line.qty} received`}>
                          <span className="block h-full rounded-full bg-acc" style={{ width: `${pct}%` }} />
                        </span>
                        {line.receivedQty} of {line.qty} in
                      </div>
                    </div>
                    <div className="text-right text-[13px]">
                      <b className="block tabular-nums">{money(avg)}</b>
                      <span className="text-[12px] text-mute">landed each</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {items.length ? (
            <Card title="Items from this order" aside={`${items.length}`}>
              <ItemGrid>
                {items.map((it) => (
                  <ItemCard key={it.id} it={it} />
                ))}
              </ItemGrid>
            </Card>
          ) : null}

          {tools.length ? (
            <Card title="Tools from this order" aside={`${tools.length}`}>
              <ItemGrid>
                {tools.map((t) => (
                  <ToolCard key={t.id} t={t} />
                ))}
              </ItemGrid>
              <Link href="/tools" className="mt-3 inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink">
                <Wrench className="size-3.5" aria-hidden /> All tools
              </Link>
            </Card>
          ) : null}

          <Card title="Parcels" aside={shipments.length ? `${shipments.length}` : undefined}>
            {shipments.length === 0 ? (
              <p className="text-[14px] text-mute">No tracking numbers yet. {canEdit ? "Add them with Edit." : ""}</p>
            ) : (
              <ul className="grid gap-4">
                {shipments.map((s) => {
                  const ss = SHIP_STATUS[s.status];
                  const carrier = s.carrier as Carrier;
                  const link = carrierTrackingUrl(carrier, s.trackingNumber);
                  const live = carrierConfigured(carrier);
                  const events = parseEvents(s.events);
                  return (
                    <li key={s.id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <b className="text-[14px]">{CARRIER_LABEL[carrier]}</b> <span className="break-all font-mono text-[13px] text-mute">{s.trackingNumber}</span>
                        </div>
                        {ss ? <Pill tone={ss.tone}>{ss.label}</Pill> : null}
                      </div>
                      <p className="mt-1 text-[13px] text-mute">
                        {s.statusText && s.statusText.toLowerCase() !== ss?.label.toLowerCase() ? `${s.statusText}. ` : ""}
                        {s.status === "delivered" && s.deliveredAt ? `Delivered ${dateTime(s.deliveredAt)}. ` : ""}
                        {s.eta && s.status !== "delivered" ? `Expected ${shortDate(s.eta)}. ` : ""}
                        {s.manual ? "Set by hand. " : live ? (s.lastCheckedAt ? `Checked ${dateTime(s.lastCheckedAt)}.` : "Not checked yet.") : "No API keys for this carrier, so TIMS can't check it."}
                      </p>
                      {s.lastError ? <p className="mt-1 text-[13px] text-red">{s.lastError}</p> : null}
                      {events.length ? (
                        <ol className="mt-3 grid gap-2 border-l-2 border-line pl-3 text-[13px]">
                          {events.slice(0, 6).map((e, i) => (
                            <li key={i}>
                              <span className={i === 0 ? "font-medium" : ""}>{e.text}</span>
                              <span className="block text-[12px] text-mute">{[e.at ? dateTime(e.at) : null, e.place].filter(Boolean).join(" · ")}</span>
                            </li>
                          ))}
                        </ol>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {link ? (
                          <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] hover:bg-panel">
                            <ExternalLink className="size-3.5" aria-hidden /> {CARRIER_LABEL[carrier]} page
                          </a>
                        ) : null}
                        {canEdit && live && open ? (
                          <form action={checkShipmentAction.bind(null, po.number, s.id)}>
                            <button className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] hover:bg-panel">
                              <RefreshCw className="size-3.5" aria-hidden /> Check now
                            </button>
                          </form>
                        ) : null}
                        {canEdit && open && s.status !== "delivered" ? (
                          <form action={setShipmentStatusAction.bind(null, po.number, s.id)} className="flex gap-2">
                            {s.status !== "in_transit" ? (
                              <button name="status" value="in_transit" className="inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-[13px] hover:bg-panel">
                                Mark shipped
                              </button>
                            ) : null}
                            <button name="status" value="delivered" className="inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-[13px] hover:bg-panel">
                              Mark delivered
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Card title="What it cost" aside={money(total)}>
            {total > 0 ? (
              <>
                <div className="flex h-3 overflow-hidden rounded-full bg-panel" role="img" aria-label={parts.map((x) => `${x.label} ${money(x.cents)}`).join(", ")}>
                  {parts.map((x) => (
                    <span key={x.label} style={{ width: `${(x.cents / total) * 100}%`, background: x.color }} />
                  ))}
                </div>
                <dl className="mt-3 grid gap-1.5 text-[14px]">
                  {parts.map((x) => (
                    <div key={x.label} className="flex items-center justify-between gap-2">
                      <dt className="flex items-center gap-2 text-mute">
                        <span className="size-2.5 rounded-[3px]" style={{ background: x.color }} /> {x.label}
                      </dt>
                      <dd className="tabular-nums">{money(x.cents)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-[13px] text-mute">Shipping, fees and tax are split across the lines by price. That&apos;s the landed cost each item gets when you receive it.</p>
              </>
            ) : (
              <p className="text-[14px] text-mute">No prices yet.</p>
            )}
          </Card>

          {roll && (roll.sold || roll.writtenOffCents) ? (
            <Card title="How it's selling" aside={`${roll.sold} of ${roll.items} sold`}>
              <div className="grid gap-2 text-[14px]">
                <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-panel" role="img" aria-label={`${money(roll.netCents)} back from sales, ${money(roll.inStockCents)} still in stock, ${money(roll.writtenOffCents)} written off`}>
                  {[
                    { v: roll.netCents, c: "bg-acc" },
                    { v: roll.inStockCents, c: "bg-mute/40" },
                    { v: roll.writtenOffCents, c: "bg-red/60" },
                  ]
                    .filter((x) => x.v > 0)
                    .map((x, i) => (
                      <i key={i} className={`block ${x.c}`} style={{ flexGrow: x.v }} />
                    ))}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[13px] text-mute">
                  <dt>Sold for</dt>
                  <dd className="text-right tabular-nums">{money(roll.revenueCents)}</dd>
                  <dt>After fees and postage</dt>
                  <dd className="text-right tabular-nums">{money(roll.netCents)}</dd>
                  <dt>Still in stock, at cost</dt>
                  <dd className="text-right tabular-nums">{money(roll.inStockCents)}</dd>
                  {roll.writtenOffCents ? (
                    <>
                      <dt>Written off</dt>
                      <dd className="text-right tabular-nums">{money(roll.writtenOffCents)}</dd>
                    </>
                  ) : null}
                  <dt className="font-medium text-ink">{roll.profitCents < 0 ? "Loss" : "Profit"} so far</dt>
                  <dd className={`text-right font-semibold tabular-nums ${roll.profitCents < 0 ? "text-red" : "text-acc"}`}>{money(Math.abs(roll.profitCents))}</dd>
                </dl>
              </div>
            </Card>
          ) : null}

          <Card title="Details">
            <dl className="grid gap-2 text-[14px]">
              <div className="flex justify-between gap-3">
                <dt className="text-mute">Order number</dt>
                <dd className="truncate font-mono">{po.orderRef ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-mute">Ordered</dt>
                <dd>{shortDate(po.orderedAt)}</dd>
              </div>
              {po.url ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-mute">Listing</dt>
                  <dd className="min-w-0">
                    <a href={po.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-center gap-1 underline">
                      <span className="truncate">{new URL(po.url).hostname}</span> <ExternalLink className="size-3.5 flex-none" aria-hidden />
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
            {po.notes ? <p className="mt-3 whitespace-pre-wrap border-t border-line pt-3 text-[14px]">{po.notes}</p> : null}
          </Card>

          {canEdit ? (
            <Card title="Manage">
              <div className="flex flex-wrap gap-2">
                {po.status === "cancelled" || got === 0 ? (
                  <form action={cancelPurchaseAction.bind(null, po.number)}>
                    <Button variant="secondary">{po.status === "cancelled" ? "Reopen order" : "Cancel order"}</Button>
                  </form>
                ) : null}
                {got > 0 ? <p className="text-[13px] text-mute">Items have been received from this order, so it stays on record.</p> : null}
              </div>
              {user.role === "owner" && items.length === 0 && tools.length === 0 && got === 0 ? (
                <form action={deletePurchaseAction.bind(null, po.number)} className="mt-4 border-t border-line pt-3">
                  <details>
                    <summary className="cursor-pointer text-[13px] text-mute">Delete this order</summary>
                    <div className="mt-3 grid gap-2 text-[14px]">
                      <span className="text-mute">Deletes {po.number}, its lines and parcels. This can&apos;t be undone.</span>
                      <Button variant="danger">
                        <Trash2 className="size-4" aria-hidden /> Delete permanently
                      </Button>
                    </div>
                  </details>
                </form>
              ) : null}
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
