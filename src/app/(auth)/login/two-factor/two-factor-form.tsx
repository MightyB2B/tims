"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Alert, Button, Field, Input } from "@/components/ui";
import { verifySecondFactorAction } from "../../actions";

export function TwoFactorForm() {
  const [state, action, pending] = useActionState(verifySecondFactorAction, undefined);
  const [kind, setKind] = useState<"totp" | "backup">("totp");
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="kind" value={kind} />
      {kind === "totp" ? (
        <Field label="Code" htmlFor="code">
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus className="font-mono text-2xl tracking-[0.4em]" placeholder="000000" />
        </Field>
      ) : (
        <Field label="Backup code" htmlFor="code" hint="Each backup code works once.">
          <Input id="code" name="code" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={32} required autoFocus className="font-mono" />
        </Field>
      )}
      {state?.error ? <Alert>{state.error}</Alert> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Checking…" : "Continue"}
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-[13px] text-mute">
        <button type="button" className="underline-offset-2 hover:underline" onClick={() => setKind(kind === "totp" ? "backup" : "totp")}>
          {kind === "totp" ? "Lost your phone? Use a backup code." : "Use an authenticator code instead"}
        </button>
        <Link href="/login" className="hover:underline">
          Start over
        </Link>
      </div>
    </form>
  );
}
