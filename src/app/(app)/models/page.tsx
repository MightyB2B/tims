import Link from "next/link";
import { Plus } from "lucide-react";
import { Art } from "@/components/art";
import { ButtonLink, Empty, PageHead } from "@/components/ui";
import { money } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { listModels } from "@/lib/test-data";

export const metadata = { title: "Models" };

export default async function ModelsPage() {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const rows = await listModels();

  return (
    <>
      <PageHead
        title="Models"
        sub="Reusable references: the checklist to test with and the parts to pull. Nothing needs a Model."
        actions={
          canEdit ? (
            <ButtonLink href="/models/new">
              <Plus className="size-4" aria-hidden /> New model
            </ButtonLink>
          ) : null
        }
      />
      {rows.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ model: m, art, categoryName, templateName, parts, items }) => {
            const total = parts.reduce((s, p) => s + p.valueCents, 0);
            return (
              <li key={m.id}>
                <Link href={canEdit ? `/models/${m.id}` : "/models"} className="grid h-full gap-3 rounded-2xl border border-line bg-win p-4 hover:border-mute">
                  <span className="flex items-center gap-3">
                    <span className="studio grid size-14 flex-none place-items-center rounded-xl">
                      <Art kind={art ?? "box"} className="w-[70%]" />
                    </span>
                    <span className="min-w-0">
                      <b className="block truncate text-[15px] font-semibold">{[m.brand, m.name].filter(Boolean).join(" ")}</b>
                      <span className="block truncate text-[13px] text-mute">{[m.modelNumber, categoryName].filter(Boolean).join(" · ") || "No category"}</span>
                    </span>
                  </span>
                  {parts.length ? (
                    // The part values as a stacked bar: what the parts are worth, roughly.
                    <span className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-panel" role="img" aria-label={`${parts.length} parts, about ${money(total)} in all`}>
                      {parts.map((p, i) => (
                        <i key={i} className="block bg-mute/60" style={{ flexGrow: Math.max(p.valueCents, 1) }} />
                      ))}
                    </span>
                  ) : null}
                  <span className="flex flex-wrap gap-x-3 text-[13px] text-mute">
                    <span>{parts.length ? `${parts.length} parts${total ? ` · ~${money(total)}` : ""}` : "No parts listed"}</span>
                    <span>{templateName ?? "Category checklist"}</span>
                    {items ? <span>{items} item{items === 1 ? "" : "s"}</span> : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty art={<Art kind="console" className="w-24" />} title="No models yet">
          Add the hardware you see often, like “Nintendo Wii RVL-001”. Give it a checklist and the parts worth pulling, and testing and part-outs start from there.
          {canEdit ? (
            <div className="mt-4">
              <ButtonLink href="/models/new">
                <Plus className="size-4" aria-hidden /> New model
              </ButtonLink>
            </div>
          ) : null}
        </Empty>
      )}
    </>
  );
}
