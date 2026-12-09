"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import {
  changePasswordAction,
  confirmTwoFactorAction,
  disableTwoFactorAction,
  newBackupCodesAction,
  passkeyAddedAction,
  removePasskeyAction,
  revokeOtherSessionsAction,
  revokeSessionAction,
  startTwoFactorAction,
} from "./actions";

function Result({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error) return <Alert>{state.error}</Alert>;
  if (state?.ok) return <Alert tone="ok">{state.ok}</Alert>;
  return null;
}

export function ChangePasswordForm({ hasSecondFactor }: { hasSecondFactor: boolean }) {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="grid gap-3">
      <Field label="Current password" htmlFor="current">
        <Input id="current" name="current" type="password" autoComplete="current-password" required maxLength={256} />
      </Field>
      <Field label="New password" htmlFor="next" hint={hasSecondFactor ? "At least 8 characters, since two-step sign-in is on." : "At least 15 characters. A few unrelated words works well."}>
        <Input id="next" name="next" type="password" autoComplete="new-password" required minLength={hasSecondFactor ? 8 : 15} maxLength={128} />
      </Field>
      <Field label="Type it again" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required maxLength={128} />
      </Field>
      <Result state={state} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}

function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-2 rounded-xl border border-line p-3">
      <p className="text-[13px] text-mute">Backup codes: each works once if you lose your phone. Store them in your password manager. They won&apos;t be shown again.</p>
      <ul className="grid grid-cols-2 gap-1 font-mono text-[14px]">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <Button
        type="button"
        variant="ghost"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(codes.join("\n"));
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy codes"}
      </Button>
    </div>
  );
}

export function TwoFactorSetup() {
  const [start, startAction, starting] = useActionState(startTwoFactorAction, undefined);
  const [confirm, confirmAction, confirming] = useActionState(confirmTwoFactorAction, undefined);
  const router = useRouter();

  if (confirm?.ok) {
    return (
      <div className="grid gap-3">
        <Alert tone="ok">{confirm.ok}</Alert>
        <Button type="button" onClick={() => router.refresh()}>
          Continue
        </Button>
      </div>
    );
  }

  if (start?.qr) {
    return (
      <div className="grid gap-4">
        <ol className="grid list-decimal gap-1 pl-5 text-[14px] text-mute">
          <li>Scan this with an authenticator app (1Password, Bitwarden, Google Authenticator, Authy…).</li>
          <li>Save the backup codes below.</li>
          <li>Enter the 6-digit code the app shows.</li>
        </ol>
        <div className="flex flex-wrap items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={start.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-xl bg-white p-2" />
          <details className="min-w-0 flex-1 text-[13px] text-mute">
            <summary className="cursor-pointer">Can&apos;t scan? Enter the key by hand</summary>
            <code className="mt-2 block break-all font-mono text-ink">{new URL(start.uri!).searchParams.get("secret")}</code>
          </details>
        </div>
        {start.backupCodes ? <BackupCodes codes={start.backupCodes} /> : null}
        <form action={confirmAction} className="grid gap-3">
          <Field label="Code from your app" htmlFor="totp-code">
            <Input id="totp-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required className="font-mono text-xl tracking-[0.3em]" />
          </Field>
          <Result state={confirm} />
          <Button type="submit" disabled={confirming}>
            {confirming ? "Checking…" : "Turn on two-step sign-in"}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <form action={startAction} className="grid gap-3">
      <Field label="Confirm your password to start" htmlFor="tf-password">
        <Input id="tf-password" name="password" type="password" autoComplete="current-password" required maxLength={256} />
      </Field>
      <Result state={start} />
      <Button type="submit" disabled={starting}>
        {starting ? "Starting…" : "Set up two-step sign-in"}
      </Button>
    </form>
  );
}

export function TwoFactorManage({ canDisable }: { canDisable: boolean }) {
  const [codes, codesAction, making] = useActionState(newBackupCodesAction, undefined);
  const [off, offAction, turningOff] = useActionState(disableTwoFactorAction, undefined);
  return (
    <div className="grid gap-4">
      <form action={codesAction} className="grid gap-2">
        <Field label="New backup codes" htmlFor="bc-password" hint="Replaces your old codes. Confirm your password.">
          <Input id="bc-password" name="password" type="password" autoComplete="current-password" required maxLength={256} />
        </Field>
        <Button type="submit" variant="secondary" disabled={making}>
          Make new backup codes
        </Button>
      </form>
      {codes?.backupCodes ? <BackupCodes codes={codes.backupCodes} /> : <Result state={codes} />}
      {canDisable ? (
        <details>
          <summary className="cursor-pointer text-[13px] text-mute">Turn off two-step sign-in</summary>
          <form action={offAction} className="mt-2 grid gap-2">
            <Input name="password" type="password" autoComplete="current-password" required maxLength={256} aria-label="Password" placeholder="Your password" />
            <Button type="submit" variant="danger" disabled={turningOff}>
              Turn off
            </Button>
            <Result state={off} />
          </form>
        </details>
      ) : null}
    </div>
  );
}

export function Passkeys({ keys }: { keys: { id: string; name: string | null; createdAt: string | null }[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="grid gap-3">
      {keys.length ? (
        <ul className="grid gap-1 text-[14px]">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
              <KeyRound className="size-4 text-mute" aria-hidden />
              <span className="truncate">{k.name || "Passkey"}</span>
              <span className="ml-auto text-[12.5px] text-mute">{k.createdAt ? new Date(k.createdAt).toLocaleDateString() : ""}</span>
              <button type="button" disabled={pending} onClick={() => start(() => removePasskeyAction(k.id))} className="min-h-9 rounded-lg px-2 text-[13px] text-mute hover:text-red">
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-mute">No passkeys yet. A passkey lets you sign in with Face ID, Touch ID or a security key, and can&apos;t be phished.</p>
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              const res = await authClient.passkey.addPasskey({ name: navigator.platform ? `Passkey on ${navigator.platform}` : "Passkey" });
              if (res?.error) setError("The passkey wasn't added. Try again.");
              else {
                await passkeyAddedAction();
                router.refresh();
              }
            } catch {
              setError("The passkey wasn't added.");
            }
          })
        }
      >
        <KeyRound className="size-4" aria-hidden /> Add a passkey
      </Button>
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}

export function SessionList({ sessions }: { sessions: { id: string; current: boolean; device: string; ip: string | null; lastSeen: string }[] }) {
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-3">
      <ul className="grid gap-1 text-[14px]">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2">
            <span className="font-medium">{s.device}</span>
            {s.current ? <span className="rounded-full bg-accbg px-2 text-[12px] text-acc">This device</span> : null}
            <span className="text-[12.5px] text-mute">
              {s.ip ?? "unknown IP"} · active {s.lastSeen}
            </span>
            {!s.current ? (
              <button type="button" disabled={pending} onClick={() => start(() => revokeSessionAction(s.id))} className="ml-auto min-h-9 rounded-lg px-2 text-[13px] text-mute hover:text-red">
                Sign out
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {sessions.length > 1 ? (
        <Button type="button" variant="secondary" disabled={pending} onClick={() => start(() => revokeOtherSessionsAction())}>
          Sign out everywhere else
        </Button>
      ) : null}
    </div>
  );
}
