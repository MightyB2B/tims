import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { Trash2 } from "lucide-react";
import { db } from "@/db";
import { expense, photo } from "@/db/schema";
import { Gallery } from "@/components/gallery";
import { Alert, PageHead } from "@/components/ui";
import { EXPENSE_CATEGORY, money } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { addExpensePhotosAction, deleteExpenseAction, deleteExpensePhotoAction, updateExpenseAction } from "../../actions";
import { ExpenseForm } from "../../expense-form";

export const metadata = { title: "Expense" };

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default async function ExpensePage({ params, searchParams }: PageProps<"/budget/expenses/[id]">) {
  const user = await requireUser("editor");
  const id = Number((await params).id);
  const sp = await searchParams;
  const e = Number.isInteger(id) && id > 0 ? await db.query.expense.findFirst({ where: eq(expense.id, id) }) : undefined;
  if (!e) notFound();
  const photos = (await db.select({ id: photo.id }).from(photo).where(eq(photo.expenseId, e.id)).orderBy(asc(photo.createdAt))).map((p) => p.id);

  return (
    <>
      <nav className="mb-1 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/budget" className="hover:text-ink">
          Budget
        </Link>{" "}
        /{" "}
        <Link href="/budget/ledger" className="hover:text-ink">
          Ledger
        </Link>
      </nav>
      <PageHead title={`${e.vendor} · ${money(e.amountCents)}`} sub={EXPENSE_CATEGORY[e.category]} />
      {sp.photoError ? (
        <div className="mb-4">
          <Alert>{String(sp.photoError).slice(0, 200)}</Alert>
        </div>
      ) : null}
      <div className="grid gap-6 min-[900px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ExpenseForm
          action={updateExpenseAction.bind(null, e.id)}
          initial={{ vendor: e.vendor, amount: (e.amountCents / 100).toFixed(2), category: e.category, spentAt: ymd(e.spentAt), method: e.method, description: e.description ?? "", notes: e.notes ?? "" }}
          submitLabel="Save"
          cancelHref="/budget/ledger"
        />
        <Gallery photos={photos} cover={null} art="box" canEdit onAdd={addExpensePhotosAction.bind(null, e.id)} onRemove={deleteExpensePhotoAction.bind(null, e.id)} />
      </div>
      {user.role === "owner" ? (
        <form action={deleteExpenseAction.bind(null, e.id)} className="no-print mt-8 border-t border-line pt-4">
          <details>
            <summary className="cursor-pointer text-[13px] text-mute">Delete this expense</summary>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px]">
              <span className="text-mute">Removes it and its receipt photos from the budget. This can&apos;t be undone.</span>
              <button className="flex min-h-11 items-center gap-2 rounded-xl bg-redbg px-4 font-semibold text-red">
                <Trash2 className="size-4" aria-hidden /> Delete permanently
              </button>
            </div>
          </details>
        </form>
      ) : null}
    </>
  );
}
