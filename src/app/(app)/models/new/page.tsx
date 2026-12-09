import { PageHead } from "@/components/ui";
import { listCategories } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { listTemplates } from "@/lib/test-data";
import { saveModelAction } from "../../testing/actions";
import { ModelForm } from "../model-form";

export const metadata = { title: "New model" };

export default async function NewModelPage() {
  await requireUser("editor");
  const [cats, tpls] = await Promise.all([listCategories(), listTemplates()]);
  return (
    <>
      <PageHead title="New model" sub="A reference you can link items to." />
      <ModelForm
        action={saveModelAction.bind(null, null)}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        templates={tpls.map((t) => ({ id: t.id, label: t.name }))}
        initial={{}}
        initialParts={[]}
        submitLabel="Save model"
      />
    </>
  );
}
