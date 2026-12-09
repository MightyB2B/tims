import Link from "next/link";
import { ClipboardCheck, Plus } from "lucide-react";
import { Alert, ButtonLink, Empty, PageHead } from "@/components/ui";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { listTemplates, modelLabel } from "@/lib/test-data";

export const metadata = { title: "Checklists" };

export default async function ChecklistsPage({ searchParams }: PageProps<"/testing/checklists">) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const sp = await searchParams;
  const rows = await listTemplates();

  return (
    <>
      <nav className="mb-1 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/testing" className="hover:text-ink">
          Testing
        </Link>{" "}
        / Checklists
      </nav>
      <PageHead
        title="Checklists"
        sub="The steps for a test run. Attach one to a category or a Model."
        actions={
          canEdit ? (
            <ButtonLink href="/testing/checklists/new">
              <Plus className="size-4" aria-hidden /> New checklist
            </ButtonLink>
          ) : null
        }
      />
      {sp.saved ? (
        <div className="mb-4">
          <Alert tone="ok">Checklist saved.</Alert>
        </div>
      ) : null}
      {rows.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((t) => {
            const used = [...t.categories.map((c) => c.name), ...t.models.map((m) => modelLabel(m))];
            return (
              <li key={t.id}>
                <Link href={canEdit ? `/testing/checklists/${t.id}` : "/testing/checklists"} className="grid h-full gap-2 rounded-2xl border border-line bg-win p-4 hover:border-mute">
                  <span className="flex items-center gap-3">
                    <span className="grid size-11 flex-none place-items-center rounded-xl bg-panel">
                      <ClipboardCheck className="size-5 text-mute" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <b className="block truncate text-[15px] font-semibold">{t.name}</b>
                      <span className="text-[13px] text-mute">
                        {t.stepCount} step{t.stepCount === 1 ? "" : "s"}
                      </span>
                    </span>
                  </span>
                  {/* One dot per step: a quick sense of how long the test is. */}
                  <span className="flex flex-wrap gap-1" aria-hidden>
                    {Array.from({ length: Math.min(t.stepCount, 40) }, (_, i) => (
                      <i key={i} className="size-1.5 rounded-full bg-mute/50" />
                    ))}
                  </span>
                  <span className="text-[13px] text-mute">{used.length ? `Used for ${used.slice(0, 4).join(", ")}${used.length > 4 ? ` and ${used.length - 4} more` : ""}` : "Not attached to anything yet"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty art={<ClipboardCheck className="size-10 text-mute" aria-hidden />} title="No checklists yet">
          A checklist is a short list of yes-or-no checks, like “Powers on?” and “Reads a disc?”. Attach it to Consoles and every console gets the same test.
          {canEdit ? (
            <div className="mt-4">
              <ButtonLink href="/testing/checklists/new">
                <Plus className="size-4" aria-hidden /> New checklist
              </ButtonLink>
            </div>
          ) : null}
        </Empty>
      )}
    </>
  );
}
