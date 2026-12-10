import { notFound } from "next/navigation";
import { Card, PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { getCustomer } from "@/lib/storefront";
import { updateDeviceAction } from "../../../../actions";
import { deviceName } from "../../../../bits";
import { DeviceForm } from "../../../../device-form";

export const metadata = { title: "Edit device" };

export default async function EditDevicePage({ params }: PageProps<"/store/customers/[code]/devices/[id]">) {
  await requireUser("editor");
  const p = await params;
  const found = await getCustomer(p.code.toUpperCase());
  const d = found?.devices.find((x) => x.id === Number(p.id));
  if (!found || !d || found.customer.anonymizedAt) notFound();
  const c = found.customer;
  return (
    <>
      <PageHead title={`Edit ${deviceName(d)}`} sub={`${c.name}'s device`} />
      <div className="max-w-2xl">
        <Card>
          <DeviceForm
            action={updateDeviceAction.bind(null, c.code, d.id)}
            initial={{ kind: d.kind, brand: d.brand ?? "", model: d.model, serial: d.serial ?? "", imei: d.imei ?? "", color: d.color ?? "", notes: d.notes ?? "" }}
            submitLabel="Save"
            cancelHref={`/store/customers/${c.code}`}
          />
        </Card>
      </div>
    </>
  );
}
