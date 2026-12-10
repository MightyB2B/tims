import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { createExpenseAction } from "../../actions";
import { ExpenseForm } from "../../expense-form";

export const metadata = { title: "Add expense" };

export default async function NewExpensePage() {
  await requireUser("editor");
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return (
    <>
      <PageHead title="Add expense" sub="Spending that doesn't come through a purchase order: rent, subscriptions, postage supplies, fees." />
      <ExpenseForm action={createExpenseAction} initial={{ spentAt: today, category: "other", method: "card" }} submitLabel="Add expense" cancelHref="/budget" withPhotos />
    </>
  );
}
