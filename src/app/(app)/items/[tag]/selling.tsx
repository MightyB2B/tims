"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { MARKETPLACE } from "@/lib/labels";
import { markSoldAction, saveListingAction, type SellState } from "./sell-actions";

/** The listing and "mark sold" forms on an item page. */
export function SellForms({ tag, listingUrl, askingCents, status, today }: { tag: string; listingUrl: string | null; askingCents: number | null; status: string; today: string }) {
  const [lState, listAction, listing] = useActionState<SellState, FormData>(saveListingAction.bind(null, tag), undefined);
  const [sState, soldAction, selling] = useActionState<SellState, FormData>(markSoldAction.bind(null, tag), undefined);
  const lf = lState?.fields;
  const sf = sState?.fields;

  return (
    <div className="grid gap-4">
      <form action={listAction} className="grid gap-3">
        {lState?.error ? <Alert>{lState.error}</Alert> : lState?.ok ? <Alert tone="ok">{lState.ok}</Alert> : null}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <Field label="Listing link" htmlFor="listingUrl">
            <Input id="listingUrl" name="listingUrl" type="url" maxLength={1000} defaultValue={lf?.listingUrl ?? listingUrl ?? ""} placeholder="https://www.ebay.com/itm/…" />
          </Field>
          <Field label="Asking price" htmlFor="asking">
            <Input id="asking" name="asking" inputMode="decimal" maxLength={12} defaultValue={lf?.asking ?? (askingCents !== null ? (askingCents / 100).toFixed(2) : "")} placeholder="0.00" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {status !== "listed" ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[14px]">
              <input type="checkbox" name="markListed" defaultChecked className="size-4 accent-[var(--acc)]" /> Mark as Listed
            </label>
          ) : null}
          <Button variant="secondary" disabled={listing} className="ml-auto">
            {listing ? "Saving…" : "Save listing"}
          </Button>
        </div>
      </form>

      <details className="rounded-xl border border-line p-3" open={!!sState?.error}>
        <summary className="cursor-pointer text-[14px] font-semibold">Mark sold</summary>
        <form action={soldAction} className="mt-3 grid gap-3">
          {sState?.error ? <Alert>{sState.error}</Alert> : null}
          <div className="grid grid-cols-3 gap-3">
            <Field label="Sold for" htmlFor="sold">
              <Input id="sold" name="sold" inputMode="decimal" required maxLength={12} defaultValue={sf?.sold ?? (askingCents !== null ? (askingCents / 100).toFixed(2) : "")} placeholder="0.00" />
            </Field>
            <Field label="Fees" htmlFor="fees">
              <Input id="fees" name="fees" inputMode="decimal" maxLength={12} defaultValue={sf?.fees} placeholder="0.00" />
            </Field>
            <Field label="Postage" htmlFor="postage">
              <Input id="postage" name="postage" inputMode="decimal" maxLength={12} defaultValue={sf?.postage} placeholder="0.00" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sold on" htmlFor="soldOn">
              <Select id="soldOn" name="soldOn" defaultValue={sf?.soldOn ?? "ebay"}>
                {Object.entries(MARKETPLACE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date" htmlFor="soldAt">
              <Input id="soldAt" name="soldAt" type="date" required max={today} defaultValue={sf?.soldAt ?? today} />
            </Field>
          </div>
          <Button disabled={selling}>{selling ? "Saving…" : "Mark sold"}</Button>
        </form>
      </details>
    </div>
  );
}
