"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Search, UserPlus } from "lucide-react";
import { Art } from "@/components/art";
import { Button, Card, Empty } from "@/components/ui";
import { prefillCustomer } from "@/lib/repairs";
import type { CustomerResult } from "@/lib/storefront";
import { createCustomerAction, searchStoreAction } from "./actions";
import { DeviceThumb, deviceName, TicketPill } from "./bits";
import { CustomerForm } from "./customer-form";

/**
 * Find a customer by name, phone, email, code, device serial or IMEI, or ticket code. The search runs
 * through a server action (a POST), so names and numbers never end up in a URL. When nothing matches,
 * "Add new customer" opens a form filled in from what was typed.
 */
export function StoreSearch({ canEdit }: { canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ q: string; rows: CustomerResult[] } | null>(null);
  const [adding, setAdding] = useState<Record<string, string> | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLInputElement>(null);
  const text = q.trim();

  useEffect(() => {
    if (text.length < 2) return;
    const id = setTimeout(() => {
      start(async () => {
        const rows = await searchStoreAction(text);
        setResults({ q: text, rows });
      });
    }, 220);
    return () => clearTimeout(id);
  }, [text]);

  const shown = text.length >= 2 && results ? results : null;
  const nothing = shown && shown.q === text && !pending && shown.rows.length === 0;

  return (
    <div className="grid gap-4">
      <label className="flex h-14 items-center gap-3 rounded-2xl border border-line bg-win px-4 focus-within:border-acc">
        <Search className="size-5 flex-none text-mute" aria-hidden />
        <input
          ref={box}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAdding(null);
          }}
          placeholder="Name, phone, email, serial, IMEI or ticket number"
          aria-label="Find a customer"
          autoComplete="off"
          autoFocus
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none"
        />
        {canEdit && !adding ? (
          <Button type="button" variant="ghost" className="flex-none" onClick={() => setAdding(prefillCustomer(text))}>
            <UserPlus className="size-4" aria-hidden /> <span className="hidden sm:inline">New customer</span>
          </Button>
        ) : null}
      </label>

      {adding ? (
        <Card title="New customer">
          <CustomerForm action={createCustomerAction} initial={adding} submitLabel="Add customer" onCancel={() => setAdding(null)} />
        </Card>
      ) : nothing ? (
        <Empty art={<Art kind="phone" className="w-20" />} title="No customer matches">
          {canEdit ? (
            <span className="grid justify-items-center gap-3">
              <span>Check the spelling, or add them now.</span>
              <Button type="button" onClick={() => setAdding(prefillCustomer(text))}>
                <UserPlus className="size-4" aria-hidden /> Add new customer
              </Button>
            </span>
          ) : (
            "Check the spelling or try their phone number."
          )}
        </Empty>
      ) : shown && shown.rows.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy={pending}>
          {shown.rows.map((r) => (
            <CustomerCard key={r.customer.id} r={r} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CustomerCard({ r }: { r: CustomerResult }) {
  const c = r.customer;
  return (
    <Link href={`/store/customers/${c.code}`} className="grid gap-3 rounded-2xl border border-line bg-win p-3 transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-16px_rgba(0,0,0,.45)]">
      <div className="min-w-0">
        <b className="block truncate text-[15px] font-medium">{c.name}</b>
        <span className="block truncate text-[12.5px] text-mute">
          <span className="font-mono">{c.code}</span>
          {c.phone ? ` · ${c.phone}` : c.email ? ` · ${c.email}` : ""}
        </span>
        {r.matched ? <span className="block truncate text-[12px] text-mute">Matched {r.matched}</span> : null}
      </div>
      {r.devices.length ? (
        <div className="flex gap-1.5">
          {r.devices.slice(0, 4).map((d) => (
            <DeviceThumb key={d.id} d={d} className="size-11" />
          ))}
          {r.devices.length > 4 ? <span className="grid size-11 place-items-center rounded-lg border border-line text-[12px] text-mute">+{r.devices.length - 4}</span> : null}
        </div>
      ) : (
        <span className="text-[12.5px] text-mute">No devices yet</span>
      )}
      {r.open.length ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
          {r.open.slice(0, 2).map((t) => (
            <span key={t.code} className="flex items-center gap-1.5">
              <span className="font-mono">{t.code}</span>
              <TicketPill status={t.status} />
            </span>
          ))}
        </div>
      ) : null}
      <span className="sr-only">{r.devices.map(deviceName).join(", ")}</span>
    </Link>
  );
}
