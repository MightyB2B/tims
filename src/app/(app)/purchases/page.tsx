import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { Art } from "@/components/art";
import { PurchaseCard } from "@/components/purchase-card";
import { ButtonLink, cx, DownloadLink, Empty, PageHead } from "@/components/ui";
import { money } from "@/lib/labels";
import { listPurchases, type PoStatus } from "@/lib/purchasing";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Purchases" };

const VIEWS: { key: string; label: string; statuses?: PoStatus[] }[] = [
  { key: "open", label: "Open", statuses: ["ordered", "in_transit", "ready", "partial"] },
  { key: "arriving", label: "On the way", statuses: ["ordered", "in_transit"] },
  { key: "ready", label: "To receive", statuses: ["ready", "partial"] },
  { key: "received", label: "Received", statuses: ["received"] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] },
  { key: "all", label: "All" },
];

export default async function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  const user = await requireUser();
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.view) ?? VIEWS[0];
  const cards = await listPurchases({ statuses: view.statuses });
  const spent = cards.reduce((s, c) => s + c.totalCents, 0);

  return (
    <>
      <PageHead
        title="Purchases"
        sub={`${cards.length} ${cards.length === 1 ? "order" : "orders"} · ${money(spent)}`}
        actions={
          hasRole(user.role, "editor") ? (
            <>
              <DownloadLink href="/api/export/purchases">
                <Download className="size-4" aria-hidden /> Export CSV
              </DownloadLink>
            <ButtonLink href="/purchases/new">
              <Plus className="size-4" aria-hidden /> New purchase
            </ButtonLink>
            </>
          ) : null
        }
      />
      <div className="-mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1 text-[13px]">
        {VIEWS.map((v) => (
          <Link key={v.key} href={v.key === "open" ? "/purchases" : `/purchases?view=${v.key}`} aria-current={v.key === view.key ? "page" : undefined} className={cx("flex-none rounded-full border px-3 py-1.5", v.key === view.key ? "border-ink" : "border-line text-mute")}>
            {v.label}
          </Link>
        ))}
      </div>
      {cards.length === 0 ? (
        <Empty art={<Art kind="box" className="w-24" />} title={view.key === "open" ? "Nothing on order" : "No orders here"}>
          {view.key === "open" ? "Log a purchase when you buy something: the seller, what it cost and the tracking number. It becomes items when it arrives." : "Try another tab."}
        </Empty>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {cards.map((c) => (
            <PurchaseCard key={c.po.id} c={c} />
          ))}
        </div>
      )}
    </>
  );
}
