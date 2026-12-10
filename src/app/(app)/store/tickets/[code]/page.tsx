import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Pencil, Printer, QrCode, RotateCcw, ShoppingCart, Trash2 } from "lucide-react";
import { Gallery } from "@/components/gallery";
import { Alert, Button, ButtonLink, Card, cx, Pill } from "@/components/ui";
import { dateTime, money, PAYMENT_KIND, PAYMENT_METHOD, PO_STATUS, shortDate, TICKET_STATUS } from "@/lib/labels";
import { isOpen, nextStatuses, type TicketStatus } from "@/lib/repairs";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { statusLinkFor } from "@/lib/status-link";
import { LINK_DAYS_AFTER_CLOSE, linkWorks } from "@/lib/status-link-rules";
import { getTicket, partsInStock, redact } from "@/lib/storefront";
import { daysIn, deviceName, DeviceThumb, isOverdue, TicketPill } from "../../bits";
import { addOtherPartAction, addPaymentAction, addStockPartAction, addTicketNoteAction, addTicketPhotosAction, deleteTicketPhotoAction, removePartAction, resetStatusLinkAction, setTicketStatusAction } from "../actions";
import { NoteForm, OtherPartForm, PaymentForm, StockPartRow } from "../ticket-forms";

export async function generateMetadata({ params }: PageProps<"/store/tickets/[code]">) {
  return { title: (await params).code.toUpperCase() };
}

/** The journey along the top. Waiting steps are optional, so they show only when the ticket is in one. */
const JOURNEY: TicketStatus[] = ["checked_in", "diagnosing", "waiting_customer", "waiting_parts", "repairing", "ready", "collected"];
/** The one-tap moves offered from each status; the rest are in the "Move to" menu. */
const SUGGEST: Partial<Record<TicketStatus, TicketStatus[]>> = {
  checked_in: ["diagnosing"],
  diagnosing: ["waiting_customer", "repairing"],
  waiting_customer: ["repairing"],
  waiting_parts: ["repairing"],
  repairing: ["ready"],
  ready: ["collected"],
  unrepairable: ["collected"],
  cancelled: ["checked_in"],
};

export default async function TicketPage({ params, searchParams }: PageProps<"/store/tickets/[code]">) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const code = (await params).code.toUpperCase();
  const sp = await searchParams;
  const found = await getTicket(code);
  if (!found) notFound();
  const { ticket: t, device: d, money: m } = found;
  const c = redact(found.customer, canEdit);
  const status = t.status as TicketStatus;
  const open = isOpen(status);
  const pq = typeof sp.pq === "string" ? sp.pq.trim().slice(0, 80) : "";
  const reservedIds = new Set(found.reserved.map((r) => r.id));
  const stock = canEdit && open ? await partsInStock(pq || undefined, 12) : [];
  const stockRows = [...found.reserved.map((r) => ({ ...r, repairPart: true, reserved: true })), ...stock.filter((s) => !reservedIds.has(s.id))];
  const moves = nextStatuses(status);
  const suggested = (SUGGEST[status] ?? []).filter((s) => moves.includes(s));
  const others = moves.filter((s) => !suggested.includes(s));
  const journey = JOURNEY.filter((s) => (s !== "waiting_customer" && s !== "waiting_parts") || s === status);
  const at = journey.indexOf(status);
  const paidPct = m.chargeCents > 0 ? Math.min(100, (Math.max(0, m.paidCents) / m.chargeCents) * 100) : 0;
  const statusLink = canEdit ? await statusLinkFor(t) : null;
  const linkOpen = linkWorks({ status, closedAt: t.closedAt, updatedAt: t.updatedAt }, new Date());
  const warrantyEnds = t.closedAt && t.status === "collected" && t.warrantyDays ? new Date(t.closedAt.getTime() + t.warrantyDays * 86_400_000) : null;

  return (
    <>
      <nav className="mb-1 flex flex-wrap items-center gap-1.5 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/store" className="hover:text-ink">
          Storefront
        </Link>
        <span>
          /{" "}
          <Link href={`/store/customers/${c.code}`} className="hover:text-ink">
            {c.name}
          </Link>
        </span>
        <span>
          / <span className="font-mono">{t.code}</span>
        </span>
      </nav>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <DeviceThumb d={d} className="size-12" />
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{deviceName(d)}</h1>
        <TicketPill status={t.status} />
        {found.reserved.length && open ? <Pill tone="ok">Part arrived</Pill> : null}
        {isOverdue(t.promisedAt, t.status) ? <Pill tone="tst">Overdue</Pill> : null}
      </div>
      <div className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-mute">
        <span>Checked in {shortDate(t.createdAt)}</span>
        {open ? <span>{daysIn(t.createdAt)} days in</span> : null}
        {t.promisedAt ? (
          <span>
            Promised <b className="font-medium text-ink">{shortDate(t.promisedAt)}</b>
          </span>
        ) : null}
        {t.estimateCents !== null ? (
          <span>
            Estimate <b className="font-medium text-ink">{money(t.estimateCents)}</b>
          </span>
        ) : null}
        {d.serial ? (
          <span>
            S/N <span className="font-mono text-ink">{d.serial}</span>
          </span>
        ) : null}
        {d.imei ? (
          <span>
            IMEI <span className="font-mono text-ink">{d.imei}</span>
          </span>
        ) : null}
        {canEdit && c.phone ? (
          <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="text-ink hover:underline">
            {c.phone}
          </a>
        ) : null}
        {warrantyEnds ? <span>Warranty to {shortDate(warrantyEnds)}</span> : null}
      </div>

      {sp.photoError ? (
        <div className="mb-4">
          <Alert>{String(sp.photoError).slice(0, 200)}</Alert>
        </div>
      ) : null}

      {/* Status journey */}
      <Card className="mb-4">
        <ol className="mb-3 flex gap-1" aria-label="Repair progress">
          {journey.map((s, i) => (
            <li key={s} className="grid flex-1 gap-1.5">
              <span className={cx("h-1.5 rounded-full", open || status === "collected" ? (i <= at ? (s === "ready" || s === "collected" ? "bg-acc" : "bg-ink/60") : "bg-line") : "bg-line")} />
              <span className={cx("truncate text-[11.5px]", s === status ? "font-semibold text-ink" : "text-mute")} aria-current={s === status ? "step" : undefined}>
                {TICKET_STATUS[s]?.label}
              </span>
            </li>
          ))}
        </ol>
        {!open && status !== "collected" ? <p className="mb-3 text-[13.5px]">This repair is closed: {TICKET_STATUS[status]?.label.toLowerCase()}.</p> : null}
        {canEdit && moves.length ? (
          <div className="flex flex-wrap items-center gap-2">
            {suggested.map((s, i) => (
              <form key={s} action={setTicketStatusAction.bind(null, t.code)}>
                <input type="hidden" name="status" value={s} />
                <Button variant={i === 0 ? "primary" : "secondary"}>{s === "checked_in" ? "Reopen" : s === "collected" ? "Mark collected" : `Move to ${TICKET_STATUS[s]?.label}`}</Button>
              </form>
            ))}
            {others.length ? (
              <form action={setTicketStatusAction.bind(null, t.code)} className="flex gap-2">
                <select name="status" aria-label="Move to" defaultValue="" required className="h-11 rounded-lg border border-line bg-bg px-3 text-[14px]">
                  <option value="" disabled>
                    Move to…
                  </option>
                  {others.map((s) => (
                    <option key={s} value={s}>
                      {TICKET_STATUS[s]?.label}
                    </option>
                  ))}
                </select>
                <button className="min-h-11 rounded-xl border border-line px-3 text-[14px] font-medium hover:bg-panel">Set</button>
              </form>
            ) : null}
          </div>
        ) : null}
      </Card>

      <div className="no-print mb-5 flex flex-wrap gap-2">
        {canEdit ? (
          <ButtonLink href={`/store/tickets/${t.code}/edit`} variant="secondary">
            <Pencil className="size-4" aria-hidden /> Edit
          </ButtonLink>
        ) : null}
        <ButtonLink href={`/store/tickets/${t.code}/receipt`} variant="secondary">
          <Printer className="size-4" aria-hidden /> Receipt
        </ButtonLink>
        <ButtonLink href={`/labels/print?tickets=${t.code}`} variant="ghost">
          <QrCode className="size-4" aria-hidden /> Device tag
        </ButtonLink>
        {canEdit && open ? (
          <ButtonLink href={`/purchases/new?ticket=${t.code}`} variant="ghost">
            <ShoppingCart className="size-4" aria-hidden /> Order a part
          </ButtonLink>
        ) : null}
      </div>

      <div className="mb-4 grid gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-4">
          {statusLink ? (
            <Card title="Customer status page" aside={linkOpen ? null : "Expired"}>
              <div className="grid gap-3 text-[14px]">
                <p className="text-mute">
                  The QR code on the receipt opens a read-only page for the customer: the device, its status, dates, parts on order and what&apos;s left to pay. No contact details, serials or notes.
                  {linkOpen ? "" : ` The link stopped working ${LINK_DAYS_AFTER_CLOSE} days after this repair closed.`}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={statusLink} target="_blank" rel="noreferrer" className="flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-medium hover:bg-panel">
                    <ExternalLink className="size-3.5" aria-hidden /> Open it
                  </a>
                  <form action={resetStatusLinkAction.bind(null, t.code)}>
                    <details>
                      <summary className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[13px] text-mute hover:text-ink">
                        <RotateCcw className="size-3.5" aria-hidden /> Reset link
                      </summary>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
                        <span className="text-mute">Receipts already printed will stop opening it. Reprint the receipt afterwards.</span>
                        <Button variant="secondary" className="min-h-9 px-3 text-[13px]">
                          Reset
                        </Button>
                      </div>
                    </details>
                  </form>
                </div>
              </div>
            </Card>
          ) : null}
          <Card title="What's wrong">
            <div className="grid gap-3 text-[14px]">
              <p className="whitespace-pre-wrap">{t.issue}</p>
              {t.condition ? (
                <p className="whitespace-pre-wrap text-mute">
                  <b className="font-medium text-ink">Condition: </b>
                  {t.condition}
                </p>
              ) : null}
              <p className="text-mute">
                <b className="font-medium text-ink">Left with it: </b>
                {t.accessories || "Just the device"}
              </p>
              <p className="text-mute">{t.customerUnlocks ? "They'll unlock it when asked." : "They won't be unlocking it; test without the passcode."}</p>
              {t.resolution ? (
                <p className="whitespace-pre-wrap">
                  <b className="font-medium">Repair notes: </b>
                  {t.resolution}
                </p>
              ) : null}
            </div>
          </Card>
          <Gallery photos={found.photos} cover={null} art={d.kind === "other" ? "box" : d.kind} canEdit={canEdit} onAdd={addTicketPhotosAction.bind(null, t.code)} onRemove={deleteTicketPhotoAction.bind(null, t.code)} />
        </div>

        <div className="grid content-start gap-4">
          <Card title="Charges">
            <div className="grid gap-3 text-[14px]">
              <dl className="grid gap-1.5">
                <div className="flex justify-between">
                  <dt className="text-mute">Labour</dt>
                  <dd className="tabular-nums">{money(t.labourCents)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-mute">Parts</dt>
                  <dd className="tabular-nums">{money(m.partsPriceCents)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-1.5 font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{money(m.chargeCents)}</dd>
                </div>
              </dl>
              <div className="h-2 overflow-hidden rounded-full bg-line/60" role="img" aria-label={`${money(m.paidCents)} of ${money(m.chargeCents)} paid`}>
                <span className="block h-full rounded-full bg-acc" style={{ width: `${paidPct}%` }} />
              </div>
              <div className="flex justify-between text-[13.5px]">
                <span className="text-mute">Paid {money(m.paidCents)}</span>
                <b className={cx("font-semibold tabular-nums", m.balanceCents === 0 && m.chargeCents > 0 ? "text-acc" : "text-ink")}>
                  {m.balanceCents > 0 ? `${money(m.balanceCents)} due` : m.balanceCents < 0 ? `${money(-m.balanceCents)} in credit` : m.chargeCents > 0 ? "Paid in full" : "Nothing charged yet"}
                </b>
              </div>
              {canEdit ? <p className="text-[12.5px] text-mute">Parts cost you {money(m.partsCostCents)}, so the job makes {money(m.marginCents)}. Set labour with Edit.</p> : null}
            </div>
          </Card>

          <Card title={`Parts · ${found.parts.length}`}>
            <div className="grid gap-3">
              {found.parts.length ? (
                <ul className="grid divide-y divide-line text-[13.5px]">
                  {found.parts.map(({ part: p, tag }) => (
                    <li key={p.id} className="flex items-center gap-2 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{p.description}</span>
                        <span className="block text-[12px] text-mute">
                          {tag ? (
                            <Link href={`/items/${tag}`} className="font-mono hover:underline">
                              {tag}
                            </Link>
                          ) : (
                            "Not from stock"
                          )}{" "}
                          · cost {money(p.costCents)}
                        </span>
                      </span>
                      <span className="tabular-nums">{money(p.priceCents)}</span>
                      {canEdit && open ? (
                        <form action={removePartAction.bind(null, t.code, p.id)}>
                          <Button variant="ghost" className="size-10 px-0" aria-label={`Remove ${p.description}`} title={tag ? "Remove, and put it back in stock" : "Remove"}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-mute">No parts used yet.</p>
              )}
              {found.ordered.length ? (
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] text-mute">
                  Ordered for this job:
                  {found.ordered.map((o) => (
                    <Link key={o.number} href={`/purchases/${o.number}`} className="flex items-center gap-1.5 hover:underline">
                      <span className="font-mono text-ink">{o.number}</span> <Pill tone={PO_STATUS[o.status]?.tone}>{PO_STATUS[o.status]?.label}</Pill>
                    </Link>
                  ))}
                </p>
              ) : null}
              {canEdit && open ? (
                <details className="grid gap-3" open={!!pq || found.reserved.length > 0}>
                  <summary className="cursor-pointer text-[13.5px] font-medium">Add a part from stock</summary>
                  <form action={`/store/tickets/${t.code}`} className="mt-3">
                    <input name="pq" defaultValue={pq} placeholder="Filter stock by name or tag…" aria-label="Filter stock" className="h-11 w-full rounded-lg border border-line bg-bg px-3 outline-none focus:border-acc" />
                  </form>
                  <div className="mt-2 grid gap-2">
                    {stockRows.length ? stockRows.map((p) => <StockPartRow key={p.id} p={p} action={addStockPartAction.bind(null, t.code)} />) : <p className="text-[13.5px] text-mute">Nothing in stock matches. Order the part instead.</p>}
                  </div>
                </details>
              ) : null}
              {canEdit && open ? <OtherPartForm action={addOtherPartAction.bind(null, t.code)} /> : null}
            </div>
          </Card>

          <Card title="Payments">
            <div className="grid gap-3">
              {found.payments.length ? (
                <ul className="grid divide-y divide-line text-[13.5px]">
                  {found.payments.map(({ payment: p, by }) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                      <span>
                        {PAYMENT_KIND[p.kind]} · {PAYMENT_METHOD[p.method]}
                        <span className="block text-[12px] text-mute">
                          {dateTime(p.at)}
                          {by ? ` · ${by}` : ""}
                        </span>
                      </span>
                      <span className={cx("tabular-nums", p.kind === "refund" && "text-red")}>{p.kind === "refund" ? `−${money(p.amountCents)}` : money(p.amountCents)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-mute">Nothing paid yet.</p>
              )}
              {canEdit ? <PaymentForm action={addPaymentAction.bind(null, t.code)} balanceCents={m.balanceCents} /> : null}
            </div>
          </Card>
        </div>
      </div>

      <Card title="Timeline">
        <div className="grid gap-4">
          {canEdit ? <NoteForm action={addTicketNoteAction.bind(null, t.code)} /> : null}
          <ol className="grid gap-3 border-l border-line pl-4">
            {found.events.map(({ event: e, by }) => (
              <li key={e.id} className="relative text-[13.5px]">
                <span className={cx("absolute -left-[21px] top-1.5 size-2 rounded-full", e.type === "note" ? "bg-blu" : e.type === "payment" ? "bg-acc" : "bg-mute")} aria-hidden />
                <p className={cx(e.type === "note" && "whitespace-pre-wrap")}>{e.message}</p>
                <p className="text-[12px] text-mute">
                  {dateTime(e.at)}
                  {by ? ` · ${by}` : ""}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </Card>
    </>
  );
}
