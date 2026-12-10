import { PageHead } from "@/components/ui";
import { budgetTargets } from "@/lib/budget";
import { requireUser } from "@/lib/session";
import { saveLimitsAction } from "../actions";
import { LimitsForm } from "./limits-form";

export const metadata = { title: "Monthly limits" };

export default async function LimitsPage() {
  await requireUser("editor");
  const t = await budgetTargets();
  return (
    <>
      <PageHead title="Monthly limits" sub="Optional. Each shows on the Budget page as a bar that turns amber at 80% and red when you go over. Leave a box blank for no limit." />
      <LimitsForm action={saveLimitsAction} initial={Object.fromEntries([...t.entries()].map(([b, c]) => [`limit_${b}`, (c / 100).toFixed(2)]))} />
    </>
  );
}
