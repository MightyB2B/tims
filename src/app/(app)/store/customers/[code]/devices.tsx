"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Wrench } from "lucide-react";
import { Art } from "@/components/art";
import { Button, ButtonLink, Card, Empty } from "@/components/ui";
import { DEVICE_KIND } from "@/lib/labels";
import { prefillDevice } from "@/lib/repairs";
import type { FormState } from "../../actions";
import { DeviceThumb, deviceName, TicketPill } from "../../bits";
import { DeviceForm } from "../../device-form";

export type DeviceRow = { id: number; kind: string; brand: string | null; model: string; serial: string | null; imei: string | null; color: string | null; open: { code: string; status: string } | null; repairs: number };

/** The customer's devices. Typing filters them; when nothing matches, "Add device" opens pre-filled. */
export function Devices({ devices, customerCode, canEdit, onAdd }: { devices: DeviceRow[]; customerCode: string; canEdit: boolean; onAdd: (prev: FormState, form: FormData) => Promise<FormState> }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState<Record<string, string> | null>(null);
  const t = q.trim().toLowerCase();
  const rows = t ? devices.filter((d) => [d.brand, d.model, d.serial, d.imei, d.color, DEVICE_KIND[d.kind]?.label].some((v) => v?.toLowerCase().includes(t))) : devices;

  return (
    <Card
      title={`Devices · ${devices.length}`}
      aside={
        canEdit && !adding ? (
          <Button type="button" variant="ghost" className="min-h-9 px-2 text-[13px]" onClick={() => setAdding(prefillDevice(q))}>
            <Plus className="size-4" aria-hidden /> Add device
          </Button>
        ) : null
      }
    >
      {adding ? (
        <DeviceForm action={onAdd} initial={adding} submitLabel="Add device" withTicket onCancel={() => setAdding(null)} />
      ) : (
        <div className="grid gap-3">
          {devices.length > 3 || q ? (
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find a device: model, serial, IMEI…"
              aria-label="Find a device"
              className="h-11 w-full rounded-lg border border-line bg-bg px-3 outline-none focus:border-acc"
            />
          ) : null}
          {rows.length === 0 ? (
            <Empty art={<Art kind="phone" className="w-16" />} title={q ? "No device matches" : "No devices yet"}>
              {canEdit ? (
                <span className="grid justify-items-center gap-3">
                  <span>{q ? "Add it now. What you typed is filled in." : "Add the device they've brought in."}</span>
                  <Button type="button" onClick={() => setAdding(prefillDevice(q))}>
                    <Plus className="size-4" aria-hidden /> Add device
                  </Button>
                </span>
              ) : null}
            </Empty>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {rows.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-2.5">
                  <DeviceThumb d={d} />
                  <div className="grid min-w-[10rem] flex-1 gap-0.5 text-[13px] leading-snug">
                    <b className="truncate font-medium">{deviceName(d)}</b>
                    <span className="truncate text-[12px] text-mute">{[d.color, d.serial ? `S/N ${d.serial}` : null, d.imei ? `IMEI ${d.imei}` : null].filter(Boolean).join(" · ") || DEVICE_KIND[d.kind]?.label}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-mute">
                      {d.open ? (
                        <Link href={`/store/tickets/${d.open.code}`} className="flex items-center gap-1.5 hover:underline">
                          <span className="font-mono">{d.open.code}</span> <TicketPill status={d.open.status} />
                        </Link>
                      ) : (
                        <span>{d.repairs ? `${d.repairs} past repair${d.repairs === 1 ? "" : "s"}` : "No repairs yet"}</span>
                      )}
                    </span>
                  </div>
                  {canEdit ? (
                    <div className="ml-auto flex flex-none gap-1">
                      {!d.open ? (
                        <ButtonLink href={`/store/tickets/new?device=${d.id}`} variant="secondary" className="min-h-9 px-2.5 text-[12.5px]">
                          <Wrench className="size-3.5" aria-hidden /> New ticket
                        </ButtonLink>
                      ) : null}
                      <ButtonLink href={`/store/customers/${customerCode}/devices/${d.id}`} variant="ghost" className="min-h-9 px-2.5 text-[12.5px]" aria-label={`Edit ${deviceName(d)}`}>
                        <Pencil className="size-3.5" aria-hidden /> Edit
                      </ButtonLink>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
