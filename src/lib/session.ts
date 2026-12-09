import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { session as sessionTable } from "@/db/schema";
import { auth, SESSION_MAX_SECONDS } from "@/lib/auth";
import { ACCESS_REDIRECT, decideAccess, type AccessOptions } from "@/lib/access";
import type { Role } from "@/lib/roles";

export type CurrentUser = {
  id: string;
  username: string;
  name: string;
  role: Role;
  twoFactorEnabled: boolean;
  sessionId: string;
  sessionCreatedAt: Date;
};

/**
 * Data Access Layer entry point. Reads and validates the session on the server.
 * Returns a narrow user object, or null. Fails closed on any error.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  try {
    const result = await auth.api.getSession({ headers: await headers() });
    if (!result) return null;
    const { session, user } = result;
    const u = user as typeof user & { role?: string; disabled?: boolean; username?: string; twoFactorEnabled?: boolean };
    if (u.disabled) return null;
    if (!u.role || !["owner", "editor", "viewer"].includes(u.role)) return null;
    // Absolute session lifetime: 30 days from sign-in, however active.
    if (Date.now() - new Date(session.createdAt).getTime() > SESSION_MAX_SECONDS * 1000) {
      await db.delete(sessionTable).where(eq(sessionTable.id, session.id));
      return null;
    }
    return {
      id: u.id,
      username: u.username ?? u.name,
      name: u.name,
      role: u.role as Role,
      twoFactorEnabled: Boolean(u.twoFactorEnabled),
      sessionId: session.id,
      sessionCreatedAt: new Date(session.createdAt),
    };
  } catch (err) {
    unstable_rethrow(err); // let Next.js handle its own control-flow errors
    console.error("[session] lookup failed", err instanceof Error ? err.message : err);
    return null; // fail closed
  }
});

/**
 * Require a signed-in user with at least `min` role. Redirects to sign-in otherwise, and sends an
 * Owner without two-step sign-in to set it up (unless `allowPendingTwoStep`).
 */
export async function requireUser(min: Role = "viewer", opts: AccessOptions = {}): Promise<CurrentUser> {
  const user = await getCurrentUser();
  const decision = decideAccess(user, min, opts);
  if (decision !== "ok") redirect(ACCESS_REDIRECT[decision]);
  return user!;
}

/** For server actions: same check, but throws instead of redirecting a fetch. */
export async function assertUser(min: Role = "viewer", opts: AccessOptions = {}): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (decideAccess(user, min, opts) !== "ok") throw new Error("Not allowed");
  return user!;
}

/** Sensitive actions need a sign-in in the last 10 minutes. */
export function isFresh(user: CurrentUser) {
  return Date.now() - user.sessionCreatedAt.getTime() < 10 * 60 * 1000;
}
