import { PageHead } from "@/components/ui";
import { listCategories } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { listTemplates } from "@/lib/test-data";
import { saveTemplateAction } from "../../actions";
import { ChecklistForm } from "../checklist-form";

export const metadata = { title: "New checklist" };

export default async function NewChecklistPage() {
  await requireUser("editor");
  const [cats, tpls] = await Promise.all([listCategories(), listTemplates()]);
  const nameOf = new Map(tpls.map((t) => [t.id, t.name]));
  return (
    <>
      <PageHead title="New checklist" sub="The questions to answer when testing, in order." />
      <ChecklistForm
        action={saveTemplateAction.bind(null, null)}
        categories={cats.map((c) => ({ id: c.id, name: c.name, usedBy: c.testTemplateId ? (nameOf.get(c.testTemplateId) ?? null) : null }))}
        initial={{ name: "", steps: [], categoryIds: [] }}
      />
    </>
  );
}
