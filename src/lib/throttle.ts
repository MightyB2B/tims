import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { loginThrottle } from "@/db/schema";

const FREE_TRIES = 5;
const MAX_DELAY_S = 15 * 60;

/**
 * Per-account growing delay: after 5 failures, each further try must wait 30 s, 1 min, 2 min … up to 15 min.
 * There is no hard lockout, so an attacker can slow an account down but never lock its owner out for long.
 * (Better Auth separately rate-limits each IP address.)
 */
export async function secondsUntilAllowed(username: string): Promise<number> {
  const row = await db.query.loginThrottle.findFirst({ where: eq(loginThrottle.key, username) });
  if (!row || row.failures < FREE_TRIES) return 0;
  const delay = Math.min(30 * 2 ** (row.failures - FREE_TRIES), MAX_DELAY_S);
  const waited = (Date.now() - row.lastFailureAt) / 1000;
  return Math.max(0, Math.ceil(delay - waited));
}

export async function recordFailure(username: string) {
  await db
    .insert(loginThrottle)
    .values({ key: username, failures: 1, lastFailureAt: Date.now() })
    .onConflictDoUpdate({ target: loginThrottle.key, set: { failures: sql`${loginThrottle.failures} + 1`, lastFailureAt: Date.now() } });
}

export async function clearFailures(username: string) {
  await db.delete(loginThrottle).where(eq(loginThrottle.key, username));
}

export function formatWait(seconds: number) {
  return seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
}
