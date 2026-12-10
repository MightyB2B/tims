import Link from "next/link";
import { Settings } from "lucide-react";
import { ButtonLink, cx, PageHead } from "@/components/ui";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { openTickets } from "@/lib/storefront";
import { TicketCard } from "./bits";
import { StoreSearch } from "./store-search";

export const metadata = { title: "Storefront" };

/** The board's lanes. Each groups the open statuses that need the same thing next. */
const LANES = [
  { key: "in", label: "To look at", statuses: ["checked_in", "diagnosing"], edge: "border-t-line" },
  { key: "waiting", label: "Waiting", statuses: ["waiting_customer", "waiting_parts"], edge: "border-t-blu" },
  { key: "repairing", label: "Repairing", statuses: ["repairing"], edge: "border-t-amb" },
  { key: "ready", label: "Ready for pickup", statuses: ["ready"], edge: "border-t-acc" },
];

export default async function StorePage() {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const tickets = await openTickets();
  const ready = tickets.filter((t) => t.ticket.status === "ready").length;

  return (
    <>
      <PageHead
        title="Storefront"
        sub={`${tickets.length} open repair${tickets.length === 1 ? "" : "s"}${ready ? ` · ${ready} ready for pickup` : ""}. Find the customer, then their device, then check it in.`}
        actions={
          user.role === "owner" ? (
            <ButtonLink href="/settings/shop" variant="secondary">
              <Settings className="size-4" aria-hidden /> Shop details
            </ButtonLink>
          ) : null
        }
      />
      <StoreSearch canEdit={canEdit} />

      <h2 className="mb-2 mt-8 text-[15px] font-semibold">Open repairs</h2>
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
        {LANES.map((lane) => {
          const rows = tickets.filter((t) => lane.statuses.includes(t.ticket.status));
          return (
            <section key={lane.key} aria-label={lane.label} className={cx("flex min-w-[240px] flex-1 basis-0 flex-col rounded-2xl border border-t-[3px] border-line bg-panel/60", lane.edge)}>
              <header className="px-3 pb-2 pt-3">
                <h3 className="text-[14px] font-semibold">
                  {lane.label} <span className="font-normal text-mute">{rows.length}</span>
                </h3>
              </header>
              <div className="grid min-h-24 content-start gap-2 px-2 pb-2">
                {rows.length ? (
                  rows.map((r) => (
                    <TicketCard
                      key={r.ticket.id}
                      t={{ code: r.ticket.code, status: r.ticket.status, createdAt: r.ticket.createdAt, promisedAt: r.ticket.promisedAt, customerName: r.customerName, device: r.device, partArrived: r.partArrived }}
                    />
                  ))
                ) : (
                  <p className="px-1 py-6 text-center text-[13px] text-mute">Nothing here</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <p className="text-[13px] text-mute">
        Collected and closed repairs stay on each customer&apos;s page.{" "}
        <Link href="/scan" className="underline">
          Scan a receipt
        </Link>{" "}
        to open its ticket.
      </p>
    </>
  );
}
