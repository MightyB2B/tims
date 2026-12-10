import Link from "next/link";
import { desc, like } from "drizzle-orm";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { cx, PageHead } from "@/components/ui";
import { dateTime } from "@/lib/labels";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Audit log" };

const FILTERS = [
  { key: "", label: "All", like: "" },
  { key: "signin", label: "Sign-ins", like: "signin.%" },
  { key: "user", label: "Users", like: "user.%" },
  { key: "2fa", label: "Two-step", like: "2fa.%" },
  { key: "password", label: "Passwords", like: "password.%" },
  { key: "purchase", label: "Purchases", like: "purchase.%" },
  { key: "tool", label: "Tools", like: "tool.%" },
  { key: "customer", label: "Customers", like: "customer.%" },
  { key: "ticket", label: "Repairs", like: "ticket.%" },
  { key: "expense", label: "Expenses", like: "expense.%" },
  { key: "export", label: "Exports", like: "export" },
  { key: "item", label: "Deletions", like: "%.deleted" }, // items, locations and purchases
];

const BAD = new Set(["signin.failed", "signin.2fa_failed", "signin.throttled"]);

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  await requireUser("owner");
  const sp = await searchParams;
  const f = typeof sp.f === "string" && FILTERS.some((x) => x.key === sp.f) ? sp.f : "";
  const rows = await db
    .select()
    .from(auditLog)
    .where(f ? like(auditLog.action, FILTERS.find((x) => x.key === f)!.like) : undefined)
    .orderBy(desc(auditLog.at), desc(auditLog.id))
    .limit(300);

  return (
    <>
      <PageHead title="Audit log" sub="Security events, newest first. Passwords, codes and session IDs are never recorded." />
      <div className="mb-4 flex gap-1.5 overflow-x-auto text-[13px]">
        {FILTERS.map((x) => (
          <Link key={x.key} href={x.key ? `/settings/audit?f=${x.key}` : "/settings/audit"} className={cx("flex-none rounded-full border px-3 py-1.5", f === x.key ? "border-ink" : "border-line text-mute")}>
            {x.label}
          </Link>
        ))}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-[13.5px]">
          <thead className="text-left text-[12.5px] text-mute">
            <tr className="border-b border-line">
              <th className="px-3 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">Event</th>
              <th className="px-3 py-2 font-medium">Who</th>
              <th className="px-3 py-2 font-medium">Target</th>
              <th className="px-3 py-2 font-medium">IP</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0">
                <td className="whitespace-nowrap px-3 py-2 text-mute">{dateTime(r.at)}</td>
                <td className={cx("whitespace-nowrap px-3 py-2 font-mono text-[12.5px]", BAD.has(r.action) && "text-red")}>{r.action}</td>
                <td className="px-3 py-2">{r.actor ?? "—"}</td>
                <td className="px-3 py-2">{r.target ?? ""}</td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-[12px] text-mute">{r.ip ?? ""}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-mute">
                  No events yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
