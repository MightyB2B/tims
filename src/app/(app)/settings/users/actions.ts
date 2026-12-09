"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { invite, user as userTable } from "@/db/schema";
import { audit } from "@/lib/audit";
import { createLink, revokeAllSessions } from "@/lib/accounts";
import { ROLES } from "@/lib/roles";
import { assertUser } from "@/lib/session";

export type LinkState = { error?: string; url?: string; label?: string } | undefined;

export async function inviteAction(_prev: LinkState, form: FormData): Promise<LinkState> {
  const me = await assertUser("owner");
  const role = z.enum(ROLES).safeParse(form.get("role"));
  if (!role.success) return { error: "Pick a role." };
  const note = String(form.get("note") ?? "").trim().slice(0, 60) || null;
  const { url } = await createLink({ kind: "invite", role: role.data, createdBy: me.id, hours: 48, note: note ?? undefined });
  await audit("user.invited", { userId: me.id, actor: me.username, detail: { role: role.data, note } });
  revalidatePath("/settings/users");
  return { url, label: `Invite link for a new ${role.data}. It works once and expires in 48 hours. Send it privately.` };
}

export async function resetLinkAction(userId: string): Promise<LinkState> {
  const me = await assertUser("owner");
  const target = await db.query.user.findFirst({ where: eq(userTable.id, userId) });
  if (!target) return { error: "That user no longer exists." };
  // Only the newest reset link for a user works.
  await db.delete(invite).where(and(eq(invite.kind, "reset"), eq(invite.targetUserId, target.id), isNull(invite.usedAt)));
  const { url } = await createLink({ kind: "reset", role: target.role, createdBy: me.id, targetUserId: target.id, hours: 24 });
  await audit("password.reset_link", { userId: me.id, actor: me.username, target: target.username });
  return { url, label: `Password reset link for ${target.username}. It works once and expires in 24 hours.` };
}

async function ownerCount() {
  const rows = await db.select({ id: userTable.id }).from(userTable).where(and(eq(userTable.role, "owner"), eq(userTable.disabled, false)));
  return rows.length;
}

export async function setRoleAction(userId: string, form: FormData) {
  const me = await assertUser("owner");
  const role = z.enum(ROLES).safeParse(form.get("role"));
  if (!role.success || userId === me.id) return;
  const target = await db.query.user.findFirst({ where: eq(userTable.id, userId) });
  if (!target || target.role === role.data) return;
  if (target.role === "owner" && (await ownerCount()) <= 1) return; // never remove the last Owner
  await db.update(userTable).set({ role: role.data, updatedAt: new Date() }).where(eq(userTable.id, userId));
  await revokeAllSessions(userId); // new role takes effect at their next sign-in, with a fresh session
  await audit("user.role_changed", { userId: me.id, actor: me.username, target: target.username, detail: { from: target.role, to: role.data } });
  revalidatePath("/settings/users");
}

export async function setDisabledAction(userId: string, disabled: boolean) {
  const me = await assertUser("owner");
  if (userId === me.id) return;
  const target = await db.query.user.findFirst({ where: and(eq(userTable.id, userId), ne(userTable.id, me.id)) });
  if (!target) return;
  if (disabled && target.role === "owner" && (await ownerCount()) <= 1) return;
  await db.update(userTable).set({ disabled, updatedAt: new Date() }).where(eq(userTable.id, userId));
  if (disabled) await revokeAllSessions(userId);
  await audit(disabled ? "user.disabled" : "user.enabled", { userId: me.id, actor: me.username, target: target.username });
  revalidatePath("/settings/users");
}

export async function revokeUserSessionsAction(userId: string) {
  const me = await assertUser("owner");
  const target = await db.query.user.findFirst({ where: eq(userTable.id, userId) });
  if (!target) return;
  await revokeAllSessions(userId, userId === me.id ? me.sessionId : undefined);
  await audit("user.sessions_revoked", { userId: me.id, actor: me.username, target: target.username });
  revalidatePath("/settings/users");
}

export async function revokeInviteAction(id: number) {
  const me = await assertUser("owner");
  const removed = await db.delete(invite).where(and(eq(invite.id, id), isNull(invite.usedAt))).returning({ id: invite.id });
  if (removed.length) await audit("invite.revoked", { userId: me.id, actor: me.username });
  revalidatePath("/settings/users");
}
