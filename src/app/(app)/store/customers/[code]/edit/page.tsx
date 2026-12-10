import { notFound } from "next/navigation";
import { Card, PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { getCustomer } from "@/lib/storefront";
import { updateCustomerAction } from "../../../actions";
import { CustomerForm } from "../../../customer-form";

export const metadata = { title: "Edit customer" };

export default async function EditCustomerPage({ params }: PageProps<"/store/customers/[code]/edit">) {
  await requireUser("editor");
  const code = (await params).code.toUpperCase();
  const found = await getCustomer(code);
  if (!found || found.customer.anonymizedAt) notFound();
  const c = found.customer;
  return (
    <>
      <PageHead title={`Edit ${c.name}`} sub={<span className="font-mono">{c.code}</span>} />
      <div className="max-w-2xl">
        <Card>
          <CustomerForm
            action={updateCustomerAction.bind(null, c.code)}
            initial={{ name: c.name, phone: c.phone ?? "", email: c.email ?? "", address: c.address ?? "", contactPref: c.contactPref, notes: c.notes ?? "" }}
            submitLabel="Save"
            cancelHref={`/store/customers/${c.code}`}
          />
        </Card>
      </div>
    </>
  );
}
