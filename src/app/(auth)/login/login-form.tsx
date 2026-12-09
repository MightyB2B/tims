"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { passkeySignedInAction, signInAction } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(signInAction, undefined);
  const [show, setShow] = useState(false);
  const [pkError, setPkError] = useState<string | null>(null);
  const [pkBusy, setPkBusy] = useState(false);
  const router = useRouter();

  async function usePasskey() {
    setPkError(null);
    setPkBusy(true);
    try {
      const res = await authClient.signIn.passkey();
      if (res?.error) {
        setPkError("Passkey sign-in didn't work. Try again, or use your password.");
      } else {
        await passkeySignedInAction();
        router.replace("/");
        router.refresh();
      }
    } catch {
      setPkError("Passkey sign-in was cancelled.");
    } finally {
      setPkBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-4" noValidate>
        <Field label="Username" htmlFor="username">
          <Input id="username" name="username" key={state?.username ?? ""} defaultValue={state?.username} autoComplete="username webauthn" autoCapitalize="none" spellCheck={false} required maxLength={64} />
        </Field>
        <Field label="Password" htmlFor="password">
          <div className="relative">
            <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required maxLength={256} className="pr-16" aria-invalid={Boolean(state?.error)} />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-2 my-auto h-9 rounded-lg px-2 text-[13px] text-mute hover:text-ink" aria-pressed={show} aria-controls="password">
              {show ? "Hide" : "Show"}
            </button>
          </div>
        </Field>
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <Button type="button" variant="secondary" onClick={usePasskey} disabled={pkBusy}>
        <KeyRound className="size-4" aria-hidden /> {pkBusy ? "Waiting for passkey…" : "Use a passkey"}
      </Button>
      {pkError ? <Alert>{pkError}</Alert> : null}
      <p className="text-[13px] text-mute">Forgot your password? Ask the Owner for a reset link.</p>
    </div>
  );
}
