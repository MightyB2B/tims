import { AppMain } from "@/components/app-main";
import { Nav } from "@/components/nav";
import { SearchPalette } from "@/components/search-palette";
import { requireUser } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Only signs the user in for the nav. The two-step gate lives in requireUser and assertUser, which every
  // page and action calls: this layout doesn't re-render on client-side navigation, so it can't guard pages.
  const user = await requireUser("viewer", { allowPendingTwoStep: true });

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[220px_minmax(0,1fr)]">
      <Nav user={{ username: user.username, role: user.role }} />
      <AppMain>{children}</AppMain>
      <SearchPalette />
    </div>
  );
}
