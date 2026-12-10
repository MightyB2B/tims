import Link from "next/link";
import { Plus, QrCode } from "lucide-react";
import { Art } from "@/components/art";
import { ItemGrid } from "@/components/item-card";
import { ToolCard } from "@/components/tool-card";
import { ButtonLink, cx, Empty, PageHead } from "@/components/ui";
import { money } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { listTools, type ToolView } from "@/lib/tools";

export const metadata = { title: "Tools" };

const VIEWS: { key: ToolView; label: string }[] = [
  { key: "active", label: "In use" },
  { key: "retired", label: "Retired" },
  { key: "all", label: "All" },
];

export default async function ToolsPage({ searchParams }: PageProps<"/tools">) {
  const user = await requireUser();
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.view) ?? VIEWS[0];
  const q = (typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "") || undefined;
  const rows = await listTools({ view: view.key, q });
  const spent = rows.reduce((s, r) => s + r.tool.costCents, 0);
  const tab = (key: string) => {
    const p = new URLSearchParams();
    if (key !== "active") p.set("view", key);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/tools?${s}` : "/tools";
  };

  return (
    <>
      <PageHead
        title="Tools"
        sub={`${rows.length} ${rows.length === 1 ? "tool" : "tools"} · ${money(spent)}. Buy them on a purchase order with the line set to Tool, or add one by hand.`}
        actions={
          <>
            {rows.length ? (
              <ButtonLink href={`/labels/print?tools=${rows.slice(0, 200).map((r) => r.tool.code).join(",")}`} variant="secondary">
                <QrCode className="size-4" aria-hidden /> Print labels
              </ButtonLink>
            ) : null}
            {hasRole(user.role, "editor") ? (
              <ButtonLink href="/tools/new">
                <Plus className="size-4" aria-hidden /> New tool
              </ButtonLink>
            ) : null}
          </>
        }
      />
      <form action="/tools" className="mb-3">
        {view.key !== "active" ? <input type="hidden" name="view" value={view.key} /> : null}
        <input name="q" defaultValue={q} placeholder="Filter by name, code, brand, serial…" aria-label="Filter tools" className="h-11 w-full rounded-lg border border-line bg-bg px-3 outline-none focus:border-acc" />
      </form>
      <div className="-mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1 text-[13px]">
        {VIEWS.map((v) => (
          <Link key={v.key} href={tab(v.key)} aria-current={v.key === view.key ? "page" : undefined} className={cx("flex-none rounded-full border px-3 py-1.5", v.key === view.key ? "border-ink" : "border-line text-mute")}>
            {v.label}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <Empty art={<Art kind="tool" className="w-24" />} title={q ? "Nothing matches" : view.key === "active" ? "No tools yet" : "No tools here"}>
          {q ? "Try a different filter." : view.key === "active" ? "Track the gear on your bench: what it cost, where it lives, and its serial number." : "Try another tab."}
        </Empty>
      ) : (
        <ItemGrid>
          {rows.map((r) => (
            <ToolCard key={r.tool.id} t={r.tool} place={r.locationName} />
          ))}
        </ItemGrid>
      )}
    </>
  );
}
