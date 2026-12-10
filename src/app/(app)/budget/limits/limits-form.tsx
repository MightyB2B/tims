"use client";

import { useActionState } from "react";
import { Alert, Button, ButtonLink, Card, Input } from "@/components/ui";
import { BUCKET } from "@/lib/labels";
import type { FormState } from "../actions";

export function LimitsForm({ action, initial }: { action: (prev: FormState, form: FormData) => Promise<FormState>; initial: Record<string, string> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  return (
    <form action={formAction} className="grid max-w-2xl gap-4">
      <Card title="A limit for each month">
        <div className="grid gap-2">
          {Object.entries(BUCKET).map(([b, label]) => (
            <label key={b} className="flex items-center justify-between gap-3 border-b border-line py-1.5 text-[14px] last:border-0">
              <span>{label}</span>
              <span className="w-32 flex-none">
                <Input name={`limit_${b}`} inputMode="decimal" defaultValue={v[`limit_${b}`]} placeholder="No limit" aria-label={`Monthly limit for ${label}`} className="text-right" />
              </span>
            </label>
          ))}
        </div>
      </Card>
      {state?.error ? <Alert>{state.error}</Alert> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save limits"}
        </Button>
        <ButtonLink href="/budget" variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}
