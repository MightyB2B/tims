"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { inspectLinkAction, redeemLinkAction, type LinkInfo } from "../actions";

const TITLES = { setup: "Set up TIMS", invite: "Join TIMS", reset: "Choose a new password" } as const;
const ROLE: Record<string, string> = { owner: "Owner", editor: "Editor", viewer: "Viewer" };

export function WelcomeForm() {
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<LinkInfo | "loading">("loading");
  const [state, action, pending] = useActionState(redeemLinkAction, undefined);
  const [password, setPassword] = useState("");
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    // Read the token once (effects can run twice in development), then clear it from the address bar.
    if (tokenRef.current === null) tokenRef.current = window.location.hash.slice(1);
    const t = tokenRef.current;
    // Remove the token from the address bar and history right away.
    history.replaceState(null, "", window.location.pathname);
    let alive = true;
    (async () => {
      const result = t ? await inspectLinkAction(t) : null;
      if (!alive) return;
      setToken(t || null);
      setInfo(result);
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (info === "loading") return <p className="text-mute">Checking your link…</p>;
  if (!info || !token)
    return (
      <div className="grid gap-3">
        <h1 className="text-[26px] font-bold tracking-tight">Link not valid</h1>
        <p className="text-[15px] text-mute">This link has expired or was already used. Ask the Owner for a new one. For first-time setup, restart TIMS and use the new link it prints.</p>
      </div>
    );

  const len = [...password].length;
  return (
    <form action={action} className="grid gap-4">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight">{TITLES[info.kind]}</h1>
        <p className="mt-1 text-[14px] text-mute">
          {info.kind === "setup" && "Create the Owner account. The Owner manages users and settings."}
          {info.kind === "invite" && `You've been invited as ${ROLE[info.role] ?? info.role}. Pick a username and password.`}
          {info.kind === "reset" && `Resetting the password for ${info.username}. You'll be signed out everywhere.`}
        </p>
      </div>
      <input type="hidden" name="token" value={token} />
      {info.kind !== "reset" ? (
        <Field label="Username" htmlFor="username" hint="Lowercase letters, numbers, dots, dashes or underscores.">
          <Input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={32} pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{2,31}" />
        </Field>
      ) : null}
      <Field label="Password" htmlFor="password" hint={len >= 15 ? "Good length." : `At least 15 characters (${len}/15). A few unrelated words works well.`}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="Type it again" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required maxLength={128} />
      </Field>
      {state?.error ? <Alert>{state.error}</Alert> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : info.kind === "reset" ? "Change password" : "Create account"}
      </Button>
    </form>
  );
}
