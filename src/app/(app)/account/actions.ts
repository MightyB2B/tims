"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/db";
import { passkey, session } from "@/db/schema";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getPasswordHash, revokeAllSessions, setPassword } from "@/lib/accounts";
import { checkPasswordPolicy, verifyPassword } from "@/lib/password";
import { assertUser } from "@/lib/session";

/** The account page is where an Owner turns on two-step sign-in, so its actions work before that. */
const PENDING_OWNER_OK = { allowPendingTwoStep: true };

export type AcctState = { error?: string; ok?: string; qr?: string; uri?: string; backupCodes?: string[] } | undefined;

async function checkCurrentPassword(userId: string, password: string) {
  const hash = await getPasswordHash(userId);
  return Boolean(hash) && (await verifyPassword({ hash: hash!, password }));
}

const ChangePw = z.object({ current: z.string().min(1).max(256), next: z.string().max(256), confirm: z.string().max(256) });

export async function changePasswordAction(_prev: AcctState, form: FormData): Promise<AcctState> {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  const p = ChangePw.safeParse({ current: form.get("current"), next: form.get("next"), confirm: form.get("confirm") });
  if (!p.success) return { error: "Fill in all three fields." };
  if (!(await checkCurrentPassword(user.id, p.data.current))) return { error: "Your current password is incorrect." };
  if (p.data.next !== p.data.confirm) return { error: "The new passwords don't match." };
  const problem = checkPasswordPolicy(p.data.next, { username: user.username, hasSecondFactor: user.twoFactorEnabled });
  if (problem) return { error: problem };
  await setPassword(user.id, p.data.next);
  await revokeAllSessions(user.id, user.sessionId); // sign out every other device
  await audit("password.changed", { userId: user.id, actor: user.username });
  return { ok: "Password changed. Your other devices were signed out." };
}

/** Step 1 of two-step setup: confirm the password, get a QR code and backup codes. Not active until a code is verified. */
export async function startTwoFactorAction(_prev: AcctState, form: FormData): Promise<AcctState> {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  const password = String(form.get("password") ?? "").slice(0, 256);
  if (!(await checkCurrentPassword(user.id, password))) return { error: "Your password is incorrect." };
  try {
    const res = await auth.api.enableTwoFactor({ body: { password, issuer: "TIMS", method: "totp" }, headers: await headers() });
    if (!("totpURI" in res)) return { error: "Couldn't start two-step setup. Try again." };
    const qr = await QRCode.toDataURL(res.totpURI, { margin: 1, width: 220 });
    return { qr, uri: res.totpURI, backupCodes: res.backupCodes };
  } catch {
    return { error: "Couldn't start two-step setup. Try again." };
  }
}

export async function confirmTwoFactorAction(_prev: AcctState, form: FormData): Promise<AcctState> {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  const code = String(form.get("code") ?? "").replace(/\s/g, "").slice(0, 10);
  try {
    await auth.api.verifyTOTP({ body: { code }, headers: await headers() });
  } catch {
    return { error: "That code didn't work. Check the time on your phone and try the newest code." };
  }
  await audit("2fa.enabled", { userId: user.id, actor: user.username });
  revalidatePath("/", "layout");
  return { ok: "Two-step sign-in is on." };
}

export async function disableTwoFactorAction(_prev: AcctState, form: FormData): Promise<AcctState> {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  if (user.role === "owner") return { error: "The Owner must keep two-step sign-in on." };
  const password = String(form.get("password") ?? "").slice(0, 256);
  if (!(await checkCurrentPassword(user.id, password))) return { error: "Your password is incorrect." };
  try {
    await auth.api.disableTwoFactor({ body: { password }, headers: await headers() });
  } catch {
    return { error: "Couldn't turn off two-step sign-in." };
  }
  await audit("2fa.disabled", { userId: user.id, actor: user.username });
  revalidatePath("/account");
  return { ok: "Two-step sign-in is off. Your password must now be at least 15 characters next time you change it." };
}

export async function newBackupCodesAction(_prev: AcctState, form: FormData): Promise<AcctState> {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  const password = String(form.get("password") ?? "").slice(0, 256);
  if (!(await checkCurrentPassword(user.id, password))) return { error: "Your password is incorrect." };
  try {
    const res = await auth.api.generateBackupCodes({ body: { password }, headers: await headers() });
    await audit("2fa.backup_codes", { userId: user.id, actor: user.username });
    return { backupCodes: res.backupCodes, ok: "New backup codes made. The old ones no longer work." };
  } catch {
    return { error: "Couldn't make new backup codes." };
  }
}

export async function passkeyAddedAction() {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  await audit("passkey.added", { userId: user.id, actor: user.username });
  revalidatePath("/account");
}

export async function removePasskeyAction(id: string) {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  const removed = await db.delete(passkey).where(and(eq(passkey.id, id), eq(passkey.userId, user.id))).returning({ id: passkey.id });
  if (removed.length) await audit("passkey.removed", { userId: user.id, actor: user.username });
  revalidatePath("/account");
}

export async function revokeSessionAction(id: string) {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  if (id === user.sessionId) return;
  const removed = await db.delete(session).where(and(eq(session.id, id), eq(session.userId, user.id))).returning({ id: session.id });
  if (removed.length) await audit("session.revoked", { userId: user.id, actor: user.username });
  revalidatePath("/account");
}

export async function revokeOtherSessionsAction() {
  const user = await assertUser("viewer", PENDING_OWNER_OK);
  await revokeAllSessions(user.id, user.sessionId);
  await audit("user.sessions_revoked", { userId: user.id, actor: user.username, target: user.username });
  revalidatePath("/account");
}
