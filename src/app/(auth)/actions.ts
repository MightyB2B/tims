"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { invite } from "@/db/schema";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { createAccount, findLiveLink, normalizeUsername, revokeAllSessions, setPassword, USERNAME_RE, UsernameTakenError } from "@/lib/accounts";
import { checkPasswordPolicy } from "@/lib/password";
import { getCurrentUser } from "@/lib/session";
import { clearFailures, formatWait, recordFailure, secondsUntilAllowed } from "@/lib/throttle";

export type FormState = { error?: string; ok?: boolean; username?: string } | undefined;

const GENERIC = "Username or password is incorrect.";

const SignIn = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(256) });

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = SignIn.safeParse({ username: form.get("username"), password: form.get("password") });
  if (!parsed.success) return { error: GENERIC, username: String(form.get("username") ?? "").slice(0, 64) };
  const username = normalizeUsername(parsed.data.username);

  const wait = await secondsUntilAllowed(username);
  if (wait > 0) {
    await audit("signin.throttled", { actor: username });
    return { error: `Too many tries for this account. Wait ${formatWait(wait)}, then try again.`, username };
  }

  // Better Auth spends a password hash on unknown usernames too, so timing doesn't reveal which accounts exist
  // (measured: same median response for known and unknown names). Its per-IP rate limit counts every attempt.
  let twoFactor = false;
  try {
    const res = await auth.api.signInUsername({
      body: { username, password: parsed.data.password, rememberMe: true },
      headers: await headers(),
    });
    twoFactor = Boolean(res && "twoFactorRedirect" in res && res.twoFactorRedirect);
  } catch (err) {
    await recordFailure(username);
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 429) return { error: "Too many sign-in attempts from this network. Wait a minute, then try again.", username };
    await audit("signin.failed", { actor: username });
    return { error: GENERIC, username };
  }

  await clearFailures(username);
  if (twoFactor) redirect("/login/two-factor");
  await audit("signin.ok", { actor: username, detail: { method: "password" } });
  redirect("/");
}

const Code = z.object({ code: z.string().trim().min(6).max(32), kind: z.enum(["totp", "backup"]) });

export async function verifySecondFactorAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = Code.safeParse({ code: form.get("code"), kind: form.get("kind") });
  if (!parsed.success) return { error: "That code didn't work. Try again." };
  try {
    const h = await headers();
    if (parsed.data.kind === "totp") {
      await auth.api.verifyTOTP({ body: { code: parsed.data.code.replace(/\s/g, ""), trustDevice: false }, headers: h });
    } else {
      await auth.api.verifyBackupCode({ body: { code: parsed.data.code, trustDevice: false }, headers: h });
    }
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode;
    await audit("signin.2fa_failed", { detail: { kind: parsed.data.kind } });
    if (status === 401 && String((err as Error).message).toLowerCase().includes("session")) {
      return { error: "This sign-in has expired. Start again with your password." };
    }
    if (status === 429) return { error: "Too many tries. Wait a minute, then try again." };
    return { error: "That code didn't work. Try again." };
  }
  const user = await getCurrentUser();
  await audit("signin.ok", { userId: user?.id, actor: user?.username, detail: { method: parsed.data.kind } });
  redirect("/");
}

export async function signOutAction() {
  const user = await getCurrentUser();
  try {
    await auth.api.signOut({ headers: await headers() });
  } finally {
    if (user) await audit("signout", { userId: user.id, actor: user.username });
  }
  redirect("/login");
}

/** Records a passkey sign-in in the audit log (the ceremony itself runs through /api/auth). */
export async function passkeySignedInAction() {
  const user = await getCurrentUser();
  if (user) await audit("signin.passkey", { userId: user.id, actor: user.username });
}

/* ───────── Setup, invite and reset links ───────── */

export type LinkInfo = { kind: "setup" | "invite" | "reset"; role: string; username?: string } | null;

export async function inspectLinkAction(token: string): Promise<LinkInfo> {
  const link = await findLiveLink(String(token ?? ""));
  if (!link) return null;
  if (link.kind === "reset" && link.targetUserId) {
    const target = await db.query.user.findFirst({ where: (u, { eq }) => eq(u.id, link.targetUserId!) });
    return target ? { kind: "reset", role: target.role, username: target.username ?? undefined } : null;
  }
  return { kind: link.kind, role: link.role };
}

const Redeem = z.object({
  token: z.string().min(20).max(100),
  username: z.string().max(64).optional(),
  password: z.string().max(256),
  confirm: z.string().max(256),
});

export async function redeemLinkAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = Redeem.safeParse({
    token: form.get("token"),
    username: form.get("username") ?? undefined,
    password: form.get("password"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success) return { error: "Something's missing. Check the form and try again." };
  const { token, password, confirm } = parsed.data;
  const link = await findLiveLink(token);
  if (!link) return { error: "This link has expired or was already used. Ask the Owner for a new one." };
  if (password !== confirm) return { error: "The two passwords don't match." };

  if (link.kind === "reset") {
    const target = link.targetUserId ? await db.query.user.findFirst({ where: (u, { eq }) => eq(u.id, link.targetUserId!) }) : null;
    if (!target) return { error: "This link is no longer valid." };
    const problem = checkPasswordPolicy(password, { username: target.username ?? "", hasSecondFactor: Boolean(target.twoFactorEnabled) });
    if (problem) return { error: problem };
    // Mark used first so a race can't redeem the link twice.
    const used = await db.update(invite).set({ usedAt: new Date(), usedBy: target.id }).where(and(eq(invite.id, link.id), isNull(invite.usedAt))).returning();
    if (!used.length) return { error: "This link was already used." };
    await setPassword(target.id, password);
    await revokeAllSessions(target.id);
    await audit("password.reset", { userId: target.id, actor: target.username });
    redirect("/login?reset=1");
  }

  const username = normalizeUsername(parsed.data.username ?? "");
  if (!USERNAME_RE.test(username)) return { error: "Usernames are 3–32 characters: lowercase letters, numbers, dots, dashes or underscores." };
  const problem = checkPasswordPolicy(password, { username });
  if (problem) return { error: problem };

  try {
    const used = await db.update(invite).set({ usedAt: new Date() }).where(and(eq(invite.id, link.id), isNull(invite.usedAt))).returning();
    if (!used.length) return { error: "This link was already used." };
    const created = await createAccount({ username, password, role: link.role });
    await db.update(invite).set({ usedBy: created.id }).where(eq(invite.id, link.id));
    await audit(link.kind === "setup" ? "setup.created_owner" : "user.joined", { userId: created.id, actor: username, detail: { role: link.role } });
  } catch (err) {
    // Give the link back if the account couldn't be made.
    await db.update(invite).set({ usedAt: null }).where(eq(invite.id, link.id));
    if (err instanceof UsernameTakenError) return { error: err.message };
    throw err;
  }
  redirect(link.kind === "setup" ? "/login?setup=1" : "/login?joined=1");
}
