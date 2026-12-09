import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { SearchPalette } from "@/components/search-palette";
import { requireUser } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const pathname = (await headers()).get("x-pathname") ?? "/";

  // The Owner must use two-step sign-in. Until it's on, only the account page is reachable.
  if (user.role === "owner" && !user.twoFactorEnabled && !pathname.startsWith("/account")) {
    redirect("/account?require2fa=1");
  }

  // The pipeline board has seven lanes, so it uses the whole window instead of the reading column.
  const wide = pathname === "/pipeline" || pathname.startsWith("/pipeline/");

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[220px_minmax(0,1fr)]">
      <Nav user={{ username: user.username, role: user.role }} />
      <main className={`mx-auto w-full ${wide ? "max-w-none" : "max-w-[1240px]"} px-4 pb-16 pt-6 md:px-8 md:pt-8`}>{children}</main>
      <SearchPalette />
    </div>
  );
}
