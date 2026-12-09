"use client";

import { useActionState, useState, useTransition } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { ROLE_HELP, ROLE_LABEL, ROLES } from "@/lib/roles";
import { inviteAction, resetLinkAction, revokeInviteAction, revokeUserSessionsAction, setDisabledAction, type LinkState } from "./actions";

function OneTimeLink({ state }: { state: LinkState }) {
  const [copied, setCopied] = useState(false);
  if (state?.error) return <Alert>{state.error}</Alert>;
  if (!state?.url) return null;
  return (
    <div className="grid gap-2 rounded-xl border border-acc bg-accbg p-3 text-[13.5px]">
      <p>{state.label} This is the only time it&apos;s shown.</p>
      <code className="break-all rounded-lg bg-win p-2 font-mono text-[12.5px]">{state.url}</code>
      <Button
        type="button"
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(state.url!);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </Button>
    </div>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState(inviteAction, undefined);
  return (
    <form action={action} className="grid gap-3">
      <Field label="Role" htmlFor="inv-role">
        <Select id="inv-role" name="role" defaultValue="editor">
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}: {ROLE_HELP[r]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Note (optional)" htmlFor="inv-note" hint="Who it's for, so you can recognise it in the list.">
        <Input id="inv-note" name="note" maxLength={60} />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Making link…" : "Make invite link"}
      </Button>
      <OneTimeLink state={state} />
    </form>
  );
}

export function UserActions({ id, disabled, isSelf }: { id: string; disabled: boolean; isSelf: boolean }) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState<LinkState>(undefined);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5 text-[13px]">
        <button type="button" disabled={pending} className="min-h-9 rounded-lg border border-line px-2.5 hover:bg-panel" onClick={() => start(async () => setLink(await resetLinkAction(id)))}>
          Reset link
        </button>
        <button type="button" disabled={pending} className="min-h-9 rounded-lg border border-line px-2.5 hover:bg-panel" onClick={() => start(() => revokeUserSessionsAction(id))}>
          {isSelf ? "Sign out other devices" : "Sign out everywhere"}
        </button>
        {!isSelf ? (
          <button type="button" disabled={pending} className={`min-h-9 rounded-lg px-2.5 ${disabled ? "border border-line hover:bg-panel" : "bg-redbg text-red"}`} onClick={() => start(() => setDisabledAction(id, !disabled))}>
            {disabled ? "Enable" : "Disable"}
          </button>
        ) : null}
      </div>
      <OneTimeLink state={link} />
    </div>
  );
}

export function RevokeInvite({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => revokeInviteAction(id))} className="min-h-9 rounded-lg px-2 text-[13px] text-mute hover:text-red">
      Revoke
    </button>
  );
}
