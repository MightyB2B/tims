"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Art } from "@/components/art";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { money, PAYMENT_KIND, PAYMENT_METHOD } from "@/lib/labels";
import { formKey } from "@/components/form-key";
import type { FormState } from "./actions";

type Act = (prev: FormState, form: FormData) => Promise<FormState>;

/** One In stock item that can go on the job, with the price to charge for it. */
export function StockPartRow({ p, action }: { p: { id: number; tag: string; name: string; costCents: number; art: string | null; cover: string | null; repairPart: boolean; reserved?: boolean }; action: Act }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="grid gap-2 rounded-xl border border-line p-2.5">
      <input type="hidden" name="itemId" value={p.id} />
      <div className="flex items-center gap-2.5">
        <span className="studio grid size-11 flex-none place-items-center overflow-hidden rounded-lg">
          {p.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/photos/${p.cover}?s=t`} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            <Art kind={p.art} className="w-[70%]" />
          )}
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5 text-[13px] leading-snug">
          <b className="truncate font-medium">{p.name}</b>
          <span className="truncate text-[12px] text-mute">
            <span className="font-mono">{p.tag}</span> · cost {money(p.costCents)}
            {p.reserved ? " · bought for this job" : p.repairPart ? " · repair part" : ""}
          </span>
        </span>
        <label className="sr-only" htmlFor={`price-${p.id}`}>
          Price to charge for {p.tag}
        </label>
        <input id={`price-${p.id}`} name="price" inputMode="decimal" placeholder="Charge" defaultValue={state?.fields?.price} className="h-10 w-24 rounded-lg border border-line bg-bg px-2 text-[14px] outline-none focus:border-acc" />
        <Button type="submit" variant="secondary" disabled={pending} className="min-h-10 px-3 text-[13px]">
          Use
        </Button>
      </div>
      {state?.error ? <Alert>{state.error}</Alert> : null}
    </form>
  );
}

/** A part that isn't in stock: a screen protector, adhesive, or something the customer brought. */
export function OtherPartForm({ action }: { action: Act }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = state?.fields ?? {};
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_auto] sm:items-end">
      <Field label="Other part" htmlFor="op-desc">
        <Input id="op-desc" name="description" maxLength={120} defaultValue={v.description} placeholder="Screen adhesive" />
      </Field>
      <Field label="Cost" htmlFor="op-cost">
        <Input id="op-cost" name="cost" inputMode="decimal" defaultValue={v.cost} placeholder="0.00" />
      </Field>
      <Field label="Charge" htmlFor="op-price">
        <Input id="op-price" name="price" inputMode="decimal" defaultValue={v.price} placeholder="0.00" />
      </Field>
      <Button type="submit" variant="secondary" disabled={pending}>
        <Plus className="size-4" aria-hidden /> Add
      </Button>
      {state?.error ? (
        <div className="sm:col-span-4">
          <Alert>{state.error}</Alert>
        </div>
      ) : null}
    </form>
  );
}

export function PaymentForm({ action, balanceCents }: { action: Act; balanceCents: number }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = state?.fields ?? {};
  return (
    <form key={formKey(state)} action={formAction} className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <Field label="Kind" htmlFor="pay-kind">
        <Select id="pay-kind" name="kind" defaultValue={v.kind ?? "payment"}>
          {Object.entries(PAYMENT_KIND).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Paid by" htmlFor="pay-method">
        <Select id="pay-method" name="method" defaultValue={v.method ?? "card"}>
          {Object.entries(PAYMENT_METHOD).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Amount" htmlFor="pay-amount">
        <Input id="pay-amount" name="amount" inputMode="decimal" defaultValue={v.amount ?? (balanceCents > 0 ? (balanceCents / 100).toFixed(2) : "")} placeholder="0.00" />
      </Field>
      {state?.error ? (
        <div className="sm:col-span-3">
          <Alert>{state.error}</Alert>
        </div>
      ) : null}
      <Button type="submit" disabled={pending} className="sm:col-span-3">
        {pending ? "Saving…" : "Record it"}
      </Button>
    </form>
  );
}

export function NoteForm({ action }: { action: Act }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="grid gap-2">
      <label htmlFor="note" className="sr-only">
        Add a note
      </label>
      <Textarea id="note" name="note" maxLength={2000} defaultValue={state?.fields?.note} placeholder="What you found, what you told the customer…" className="min-h-20" />
      {state?.error ? <Alert>{state.error}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending} className="justify-self-start">
        Add note
      </Button>
    </form>
  );
}
