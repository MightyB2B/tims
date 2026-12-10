import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { Art } from "@/components/art";
import { ItemCard, ItemGrid } from "@/components/item-card";
import { ButtonLink, cx, DownloadLink, Empty, PageHead, Pill } from "@/components/ui";
import { listCategories, listItems } from "@/lib/inventory";
import { money, STATUS, TEST } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Items" };

export default async function ItemsPage({ searchParams }: PageProps<"/items">) {
  const user = await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const view = str("view") === "list" ? "list" : "gallery";
  const status = str("status") && STATUS[str("status")!] ? str("status") : undefined;
  const categoryId = Number(str("category")) || undefined;
  const q = str("q")?.slice(0, 80);

  const [items, cats] = await Promise.all([listItems({ status, categoryId, q }), listCategories()]);
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { view: view === "list" ? "list" : undefined, status, category: categoryId ? String(categoryId) : undefined, q, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/items?${s}` : "/items";
  };

  return (
    <>
      <PageHead
        title="Items"
        sub={`${items.length} ${items.length === 1 ? "item" : "items"}${status ? ` · ${STATUS[status].label}` : ""}`}
        actions={
          hasRole(user.role, "editor") ? (
            <>
              <DownloadLink href="/api/export/items">
                <Download className="size-4" aria-hidden /> Export items
              </DownloadLink>
              <DownloadLink href="/api/export/sales">
                <Download className="size-4" aria-hidden /> Export sales
              </DownloadLink>
            <ButtonLink href="/items/new">
              <Plus className="size-4" aria-hidden /> New item
            </ButtonLink>
            </>
          ) : null
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <form action="/items" className="flex-1 basis-60">
          {view === "list" ? <input type="hidden" name="view" value="list" /> : null}
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <input name="q" defaultValue={q} placeholder="Filter by name, tag, part number, serial, notes…" aria-label="Filter items" className="h-11 w-full rounded-lg border border-line bg-bg px-3 outline-none focus:border-acc" />
        </form>
        <div className="flex overflow-hidden rounded-xl border border-line text-[13px]" role="group" aria-label="View">
          <Link href={href({ view: undefined })} className={cx("px-3 py-2.5", view === "gallery" ? "bg-panel text-ink" : "text-mute")} aria-current={view === "gallery"}>
            Gallery
          </Link>
          <Link href={href({ view: "list" })} className={cx("px-3 py-2.5", view === "list" ? "bg-panel text-ink" : "text-mute")} aria-current={view === "list"}>
            List
          </Link>
        </div>
      </div>

      <div className="-mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1 text-[13px]">
        <Link href={href({ status: undefined })} className={cx("flex-none rounded-full border px-3 py-1.5", !status ? "border-ink" : "border-line text-mute")}>
          All
        </Link>
        {Object.entries(STATUS).map(([k, s]) => (
          <Link key={k} href={href({ status: k })} className={cx("flex-none rounded-full border px-3 py-1.5", status === k ? "border-ink" : "border-line text-mute")}>
            {s.label}
          </Link>
        ))}
        <span className="mx-1 w-px flex-none bg-line" />
        {cats.map((c) => (
          <Link key={c.id} href={href({ category: categoryId === c.id ? undefined : String(c.id) })} className={cx("flex-none rounded-full border px-3 py-1.5", categoryId === c.id ? "border-ink" : "border-line text-mute")}>
            {c.name}
          </Link>
        ))}
      </div>

      {items.length === 0 ? (
        <Empty art={<Art kind="box" className="w-24" />} title={q || status || categoryId ? "Nothing matches" : "No items yet"}>
          {q || status || categoryId ? "Try a different filter." : "Add the first thing on your shelf. Every console, board and chip gets its own tag."}
        </Empty>
      ) : view === "gallery" ? (
        <ItemGrid>
          {items.map((it) => (
            <ItemCard key={it.id} it={it} />
          ))}
        </ItemGrid>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full text-[14px]">
            <thead className="text-left text-[12.5px] text-mute">
              <tr className="border-b border-line">
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 font-medium">Tag</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="hidden px-3 py-2 font-medium sm:table-cell">Test</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Location</th>
                <th className="px-3 py-2 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="border-b border-line last:border-0 hover:bg-panel">
                  <td className="px-3 py-2">
                    <Link href={`/items/${it.tag}`} className="flex items-center gap-3">
                      <span className="studio grid size-10 flex-none place-items-center overflow-hidden rounded-lg">
                        {it.coverPhotoId ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/photos/${it.coverPhotoId}?s=t`} alt="" className="size-full object-cover" />
                        ) : (
                          <Art kind={it.art} className="w-8" />
                        )}
                      </span>
                      <span className="truncate font-medium">{it.name}</span>
                    </Link>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[12.5px] text-mute">{it.tag}</td>
                  <td className="px-3 py-2">
                    <Pill tone={STATUS[it.status]?.tone}>{STATUS[it.status]?.label}</Pill>
                  </td>
                  <td className="hidden px-3 py-2 sm:table-cell">
                    <Pill tone={TEST[it.testResult]?.tone}>{TEST[it.testResult]?.label}</Pill>
                  </td>
                  <td className="hidden px-3 py-2 text-mute md:table-cell">{it.locationName ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(it.costCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
