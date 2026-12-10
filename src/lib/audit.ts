import "server-only";
import { headers } from "next/headers";
import { and, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog } from "@/db/schema";

export type AuditAction =
  | "setup.created_owner"
  | "signin.ok"
  | "signin.failed"
  | "signin.throttled"
  | "signin.2fa_failed"
  | "signin.passkey"
  | "signout"
  | "password.changed"
  | "password.reset_link"
  | "password.reset"
  | "2fa.enabled"
  | "2fa.disabled"
  | "2fa.backup_codes"
  | "passkey.added"
  | "passkey.removed"
  | "user.invited"
  | "user.joined"
  | "user.role_changed"
  | "user.disabled"
  | "user.enabled"
  | "user.sessions_revoked"
  | "session.revoked"
  | "invite.revoked"
  | "item.deleted"
  | "location.moved"
  | "location.deleted"
  | "purchase.created"
  | "purchase.updated"
  | "purchase.cancelled"
  | "purchase.reopened"
  | "purchase.deleted"
  | "purchase.received"
  | "shipment.status_set"
  | "template.created"
  | "template.updated"
  | "template.deleted"
  | "model.created"
  | "model.updated"
  | "model.deleted"
  | "item.parted_out"
  | "tool.created"
  | "tool.updated"
  | "tool.retired"
  | "tool.restored"
  | "tool.deleted"
  | "customer.created"
  | "customer.updated"
  | "customer.deleted"
  | "device.created"
  | "device.updated"
  | "ticket.created"
  | "ticket.updated"
  | "ticket.status"
  | "ticket.part_added"
  | "ticket.part_removed"
  | "ticket.payment"
  | "ticket.refund"
  | "ticket.status_link_reset"
  | "shop.updated"
  | "expense.created"
  | "expense.updated"
  | "expense.deleted"
  | "budget.limits"
  | "export";

/** The client IP as set by Caddy (X-Real-IP). Never trusted for authorization, only recorded. */
export async function clientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-real-ip") ?? null;
  } catch {
    return null;
  }
}

/** Append to the audit log. Detail must never contain passwords, codes, tokens or session IDs. */
export async function audit(
  action: AuditAction,
  opts: { userId?: string | null; actor?: string | null; target?: string | null; detail?: Record<string, unknown> } = {},
) {
  try {
    await db.insert(auditLog).values({
      action,
      userId: opts.userId ?? null,
      actor: opts.actor ?? null,
      target: opts.target ?? null,
      ip: await clientIp(),
      detail: opts.detail ? JSON.stringify(opts.detail) : null,
    });
  } catch (err) {
    // Logging must never break the request, but the failure itself is reported.
    console.error("[audit] failed to write", action, err instanceof Error ? err.message : err);
  }
}

/** Failed sign-in events in the last `hours`, for the Owner's alert on Home. */
export async function recentFailedSignins(hours = 24) {
  const row = await db
    .select({ n: sql<number>`count(*)` })
    .from(auditLog)
    .where(and(inArray(auditLog.action, ["signin.failed", "signin.2fa_failed", "signin.throttled"]), gt(auditLog.at, new Date(Date.now() - hours * 3600_000))))
    .get();
  return Number(row?.n ?? 0);
}
