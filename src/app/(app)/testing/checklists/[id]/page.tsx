import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { PageHead } from "@/components/ui";
import { listCategories } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { getTemplate, listTemplates } from "@/lib/test-data";
import { deleteTemplateAction, saveTemplateAction } from "../../actions";
import { ChecklistForm } from "../checklist-form";

export const metadata = { title: "Edit checklist" };

export default async function EditChecklistPage({ params }: PageProps<"/testing/checklists/[id]">) {
  const user = await requireUser("editor");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const t = await getTemplate(id);
  if (!t) notFound();
  const [cats, tpls] = await Promise.all([listCategories(), listTemplates()]);
  const nameOf = new Map(tpls.map((x) => [x.id, x.name]));

  return (
    <>
      <PageHead title={t.name} sub="Changes apply to new test runs. Past runs keep the steps they were tested with." />
      <ChecklistForm
        action={saveTemplateAction.bind(null, t.id)}
        categories={cats.map((c) => ({ id: c.id, name: c.name, usedBy: c.testTemplateId && c.testTemplateId !== t.id ? (nameOf.get(c.testTemplateId) ?? null) : null }))}
        initial={{ name: t.name, steps: t.steps.map((s) => ({ q: s.q, hint: s.hint ?? "" })), categoryIds: t.categoryIds }}
      />
      {user.role === "owner" ? (
        <form action={deleteTemplateAction.bind(null, t.id)} className="mt-8 border-t border-line pt-4">
          <details>
            <summary className="cursor-pointer text-[13px] text-mute">Delete this checklist</summary>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px]">
              <span className="text-mute">Categories and Models using it will have no checklist. Past test runs are kept.</span>
              <button className="flex min-h-11 items-center gap-2 rounded-lg bg-redbg px-4 font-semibold text-red">
                <Trash2 className="size-4" aria-hidden /> Delete checklist
              </button>
            </div>
          </details>
        </form>
      ) : null}
    </>
  );
}
