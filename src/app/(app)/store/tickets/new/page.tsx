import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { customer, device } from "@/db/schema";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { shopSettings } from "@/lib/storefront";
import { deviceName, DeviceThumb } from "../../bits";
import { IntakeForm } from "../intake-form";

export const metadata = { title: "Check in a repair" };

export default async function NewTicketPage({ searchParams }: PageProps<"/store/tickets/new">) {
  await requireUser("editor");
  const sp = await searchParams;
  const id = Number(typeof sp.device === "string" ? sp.device : NaN);
  if (!Number.isInteger(id) || id <= 0) redirect("/store");
  const d = await db.query.device.findFirst({ where: eq(device.id, id) });
  const c = d ? await db.query.customer.findFirst({ where: eq(customer.id, d.customerId) }) : undefined;
  if (!d || !c || c.anonymizedAt) notFound();
  const shop = await shopSettings();

  return (
    <>
      <PageHead
        title="Check in a repair"
        sub={
          <span className="flex items-center gap-3">
            <DeviceThumb d={d} className="size-10" />
            <span>
              <b className="font-medium text-ink">{deviceName(d)}</b>
              {d.serial ? <span className="font-mono"> · {d.serial}</span> : null} for{" "}
              <Link href={`/store/customers/${c.code}`} className="underline">
                {c.name}
              </Link>
            </span>
          </span>
        }
      />
      <IntakeForm deviceId={d.id} warrantyDays={Number(shop["shop.warrantyDays"]) || 0} cancelHref={`/store/customers/${c.code}`} />
    </>
  );
}
