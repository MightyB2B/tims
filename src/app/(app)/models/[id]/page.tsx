import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { PageHead } from "@/components/ui";
import { listCategories } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { getModel, listTemplates, modelLabel } from "@/lib/test-data";
import { deleteModelAction, saveModelAction } from "../../testing/actions";
import { ModelForm } from "../model-form";

export const metadata = { title: "Edit model" };

export default async function EditModelPage({ params }: PageProps<"/models/[id]">) {
  const user = await requireUser("editor");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const m = await getModel(id);
  if (!m) notFound();
  const [cats, tpls] = await Promise.all([listCategories(), listTemplates()]);

  return (
    <>
      <PageHead title={modelLabel(m)} sub="Linked items pick up changes to the checklist and parts." />
      <ModelForm
        action={saveModelAction.bind(null, m.id)}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        templates={tpls.map((t) => ({ id: t.id, label: t.name }))}
        initial={{
          brand: m.brand ?? "",
          name: m.name,
          modelNumber: m.modelNumber ?? "",
          notes: m.notes ?? "",
          categoryId: m.categoryId ? String(m.categoryId) : "",
          testTemplateId: m.testTemplateId ? String(m.testTemplateId) : "",
        }}
        initialParts={m.parts.map((p) => ({ name: p.name, kind: p.kind, categoryId: p.categoryId ? String(p.categoryId) : "", value: p.valueCents ? (p.valueCents / 100).toFixed(2) : "" }))}
        submitLabel="Save model"
      />
      {user.role === "owner" ? (
        <form action={deleteModelAction.bind(null, m.id)} className="mt-8 border-t border-line pt-4">
          <details>
            <summary className="cursor-pointer text-[13px] text-mute">Delete this model</summary>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px]">
              <span className="text-mute">Linked items keep their details; only the link is removed.</span>
              <button className="flex min-h-11 items-center gap-2 rounded-lg bg-redbg px-4 font-semibold text-red">
                <Trash2 className="size-4" aria-hidden /> Delete model
              </button>
            </div>
          </details>
        </form>
      ) : null}
    </>
  );
}
