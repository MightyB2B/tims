import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { account, invite, session, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { hashToken, newToken } from "@/lib/tokens";
import type { Role } from "@/lib/roles";

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export function normalizeUsername(raw: string) {
  return raw.trim().toLowerCase();
}

/** Create a user with a password credential. Bypasses the disabled public sign-up endpoint on purpose. */
export async function createAccount(opts: { username: string; password: string; role: Role }) {
  const ctx = await auth.$context;
  const username = normalizeUsername(opts.username);
  const existing = await db.query.user.findFirst({ where: eq(user.username, username) });
  if (existing) throw new UsernameTakenError();
  const hashed = await ctx.password.hash(opts.password);
  const created = await ctx.internalAdapter.createUser({
    name: username,
    email: `${username}@users.tims.invalid`,
    emailVerified: true,
    username,
    displayUsername: username,
    role: opts.role,
    disabled: false,
  }, { method: "admin" });
  await ctx.internalAdapter.linkAccount({ userId: created.id, providerId: "credential", accountId: created.id, password: hashed });
  return created;
}

export class UsernameTakenError extends Error {
  constructor() {
    super("That username is taken.");
  }
}

export async function setPassword(userId: string, password: string) {
  const ctx = await auth.$context;
  const hashed = await ctx.password.hash(password);
  await ctx.internalAdapter.updatePassword(userId, hashed);
}

export async function getPasswordHash(userId: string) {
  const row = await db.query.account.findFirst({
    where: and(eq(account.userId, userId), eq(account.providerId, "credential")),
  });
  return row?.password ?? null;
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string) {
  const rows = await db.select({ id: session.id }).from(session).where(eq(session.userId, userId));
  for (const r of rows) if (r.id !== exceptSessionId) await db.delete(session).where(eq(session.id, r.id));
}

/** Create a single-use link. Returns the raw token once; only its hash is stored. */
export async function createLink(opts: { kind: "invite" | "reset" | "setup"; role: Role; createdBy?: string | null; targetUserId?: string; hours: number; note?: string }) {
  const token = newToken();
  await db.insert(invite).values({
    tokenHash: hashToken(token),
    kind: opts.kind,
    role: opts.role,
    createdBy: opts.createdBy ?? null,
    targetUserId: opts.targetUserId ?? null,
    note: opts.note ?? null,
    expiresAt: new Date(Date.now() + opts.hours * 3600_000),
  });
  return { token, url: `${env.baseURL}/welcome#${token}` };
}

/** Look up a live (unused, unexpired) link by its raw token. */
export async function findLiveLink(token: string) {
  if (!token || token.length > 100) return null;
  return (
    (await db.query.invite.findFirst({
      where: and(eq(invite.tokenHash, hashToken(token)), isNull(invite.usedAt), gt(invite.expiresAt, new Date())),
    })) ?? null
  );
}

export async function userCount() {
  const rows = await db.select({ id: user.id }).from(user).limit(1);
  return rows.length;
}
