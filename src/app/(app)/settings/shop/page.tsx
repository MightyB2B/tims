import { DownloadLink, PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { shopSettings } from "@/lib/storefront";
import { saveShopAction } from "../../store/actions";
import { ShopForm } from "./shop-form";

export const metadata = { title: "Shop details" };

export default async function ShopSettingsPage() {
  await requireUser("owner");
  const shop = await shopSettings();
  return (
    <>
      <PageHead
        title="Shop details"
        sub="What repair receipts say about your shop, and the warranty new repairs start with."
        actions={
          <DownloadLink href="/api/export/customers" title="Owner only. Every export is written to the audit log.">
            Export customers (CSV)
          </DownloadLink>
        }
      />
      <ShopForm action={saveShopAction} initial={shop} />
    </>
  );
}
