import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Pencil, Phone, Trash2 } from "lucide-react";
import { Alert, ButtonLink, Card, Pill } from "@/components/ui";
import { CONTACT_PREF, money, shortDate } from "@/lib/labels";
import { isOpen, type TicketStatus } from "@/lib/repairs";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { getCustomer, redact } from "@/lib/storefront";
import { createDeviceAction, deleteCustomerAction } from "../../actions";
import { DeviceThumb, deviceName, TicketPill } from "../../bits";
import { Devices } from "./devices";

export async function generateMetadata({ params }: PageProps<"/store/customers/[code]">) {
  return { title: (await params).code.toUpperCase() };
}

export default async function CustomerPage({ params }: PageProps<"/store/customers/[code]">) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const code = (await params).code.toUpperCase();
  const found = await getCustomer(code);
  if (!found) notFound();
  const c = redact(found.customer, canEdit);
  const gone = !!c.anonymizedAt;
  const paid = found.tickets.reduce((s, t) => s + t.money.paidCents, 0);
  const owing = found.tickets.reduce((s, t) => s + Math.max(0, t.money.balanceCents), 0);
  const deviceById = new Map(found.devices.map((d) => [d.id, d]));
  const devices = found.devices.map((d) => {
    const mine = found.tickets.filter((t) => t.ticket.deviceId === d.id);
    const open = mine.find((t) => isOpen(t.ticket.status as TicketStatus));
    return { id: d.id, kind: d.kind, brand: d.brand, model: d.model, serial: d.serial, imei: d.imei, color: d.color, open: open ? { code: open.ticket.code, status: open.ticket.status } : null, repairs: mine.length };
  });

  return (
    <>
      <nav className="mb-1 flex flex-wrap items-center gap-1.5 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/store" className="hover:text-ink">
          Storefront
        </Link>
        <span>
          / <span className="font-mono">{c.code}</span>
        </span>
      </nav>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{c.name}</h1>
        {gone ? <Pill>Deleted {shortDate(c.anonymizedAt!)}</Pill> : null}
      </div>
      <div className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-mute">
        <span>
          Spent <b className="font-medium text-ink">{money(paid)}</b>
        </span>
        <span>
          Repairs <b className="font-medium text-ink">{found.tickets.length}</b>
        </span>
        {owing ? (
          <span>
            Owes <b className="font-medium text-ink">{money(owing)}</b>
          </span>
        ) : null}
        <span>Customer since {shortDate(c.createdAt)}</span>
      </div>

      {gone ? (
        <div className="mb-4">
          <Alert tone="neu">This customer was deleted. Their contact details are gone; their repairs stay on record for the books.</Alert>
        </div>
      ) : null}

      <div className="mb-4 grid gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="grid content-start gap-4">
          <Card
            title="Contact"
            aside={
              canEdit && !gone ? (
                <ButtonLink href={`/store/customers/${c.code}/edit`} variant="ghost" className="min-h-9 px-2 text-[13px]">
                  <Pencil className="size-3.5" aria-hidden /> Edit
                </ButtonLink>
              ) : null
            }
          >
            {canEdit ? (
              <div className="grid gap-2 text-[14px]">
                {c.phone ? (
                  <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 hover:underline">
                    <Phone className="size-4 text-mute" aria-hidden /> {c.phone}
                  </a>
                ) : null}
                {c.email ? (
                  <a href={`mailto:${c.email}`} className="flex items-center gap-2 break-all hover:underline">
                    <Mail className="size-4 text-mute" aria-hidden /> {c.email}
                  </a>
                ) : null}
                {c.address ? <p className="whitespace-pre-wrap text-mute">{c.address}</p> : null}
                {!gone ? <p className="text-[13px] text-mute">Prefers: {CONTACT_PREF[c.contactPref]}</p> : null}
              </div>
            ) : (
              <p className="text-[14px] text-mute">Contact details are shown to Owners and Editors.</p>
            )}
          </Card>
          {c.notes ? (
            <Card title="Notes">
              <p className="whitespace-pre-wrap text-[14px]">{c.notes}</p>
            </Card>
          ) : null}
        </div>
        {gone ? (
          <Card title={`Devices · ${devices.length}`}>
            <p className="text-[14px] text-mute">Devices can&apos;t be added to a deleted customer.</p>
          </Card>
        ) : (
          <Devices devices={devices} customerCode={c.code} canEdit={canEdit} onAdd={createDeviceAction.bind(null, c.code)} />
        )}
      </div>

      <Card title={`Repairs · ${found.tickets.length}`}>
        {found.tickets.length === 0 ? (
          <p className="text-[14px] text-mute">No repairs yet. Start one from a device card.</p>
        ) : (
          <ul className="grid divide-y divide-line">
            {found.tickets.map(({ ticket: t, money: m }) => {
              const d = deviceById.get(t.deviceId);
              return (
                <li key={t.id}>
                  <Link href={`/store/tickets/${t.code}`} className="flex items-center gap-3 py-2.5 hover:bg-panel/60">
                    {d ? <DeviceThumb d={d} className="size-11" /> : null}
                    <span className="grid min-w-0 flex-1 gap-0.5 text-[13.5px] leading-snug">
                      <b className="truncate font-medium">{d ? deviceName(d) : "Device"}</b>
                      <span className="truncate text-[12.5px] text-mute">
                        <span className="font-mono">{t.code}</span> · {shortDate(t.createdAt)} · {t.issue}
                      </span>
                    </span>
                    <span className="grid flex-none justify-items-end gap-1 text-[13px]">
                      <TicketPill status={t.status} />
                      <span className="tabular-nums text-mute">{money(m.chargeCents)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {user.role === "owner" && !gone ? (
        <form action={deleteCustomerAction.bind(null, c.code)} className="no-print mt-8 border-t border-line pt-4">
          <details>
            <summary className="cursor-pointer text-[13px] text-mute">Delete this customer</summary>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px]">
              <span className="text-mute">Clears their name, phone, email, address and notes. Their repairs stay on record without them. This can&apos;t be undone.</span>
              <button className="flex min-h-11 items-center gap-2 rounded-xl bg-redbg px-4 font-semibold text-red">
                <Trash2 className="size-4" aria-hidden /> Delete customer
              </button>
            </div>
          </details>
        </form>
      ) : null}
    </>
  );
}
