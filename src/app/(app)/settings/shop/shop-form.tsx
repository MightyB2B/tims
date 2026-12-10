"use client";

import { useActionState } from "react";
import { Alert, Button, Card, Field, Input, Textarea } from "@/components/ui";
import type { FormState } from "../../store/actions";

/** The shop details printed at the top and bottom of every repair receipt. */
export function ShopForm({ action, initial }: { action: (prev: FormState, form: FormData) => Promise<FormState>; initial: Record<string, string> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  return (
    <form action={formAction} className="grid max-w-2xl gap-4">
      <Card title="On the receipt">
        <div className="grid gap-4">
          <Field label="Shop name" htmlFor="s-name">
            <Input id="s-name" name="shop.name" required maxLength={80} defaultValue={v["shop.name"]} />
          </Field>
          <Field label="Address" htmlFor="s-address">
            <Textarea id="s-address" name="shop.address" maxLength={300} defaultValue={v["shop.address"]} className="min-h-20" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone" htmlFor="s-phone">
              <Input id="s-phone" name="shop.phone" type="tel" maxLength={40} defaultValue={v["shop.phone"]} />
            </Field>
            <Field label="Email" htmlFor="s-email">
              <Input id="s-email" name="shop.email" type="email" maxLength={200} defaultValue={v["shop.email"]} />
            </Field>
          </div>
        </div>
      </Card>
      <Card title="Repairs">
        <div className="grid gap-4">
          <Field label="Default warranty (days)" htmlFor="s-warranty" hint="New tickets start with this. Change it per ticket when you need to.">
            <Input id="s-warranty" name="shop.warrantyDays" type="number" min={0} max={3650} defaultValue={v["shop.warrantyDays"]} className="max-w-32" />
          </Field>
          <Field label="Terms" htmlFor="s-terms" hint="Printed in small type at the bottom of every receipt.">
            <Textarea id="s-terms" name="shop.terms" maxLength={2000} defaultValue={v["shop.terms"]} className="min-h-32" />
          </Field>
        </div>
      </Card>
      {state?.error ? <Alert>{state.error}</Alert> : state?.fields?.saved ? <Alert tone="ok">Saved. Receipts use the new details from now on.</Alert> : null}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
