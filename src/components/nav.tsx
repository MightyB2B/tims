"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, ClipboardCheck, Home, Kanban, Library, LayoutGrid, LogOut, QrCode, ScanLine, ScrollText, Search, Settings, Shield, ShoppingCart, Store, Users, Wallet, Wrench } from "lucide-react";
import { signOutAction } from "@/app/(auth)/actions";
import { cx } from "@/components/ui";

const MAIN = [
  { href: "/", label: "Home", icon: Home },
  { href: "/store", label: "Storefront", icon: Store },
  { href: "/pipeline", label: "Pipeline", icon: Kanban },
  { href: "/testing", label: "Testing", icon: ClipboardCheck },
  { href: "/purchases", label: "Purchases", icon: ShoppingCart },
  { href: "/budget", label: "Budget", icon: Wallet },
  { href: "/items", label: "Items", icon: LayoutGrid },
  { href: "/models", label: "Models", icon: Library },
  { href: "/locations", label: "Locations", icon: Boxes },
  { href: "/tools", label: "Tools", icon: Wrench },
  { href: "/labels", label: "Labels", icon: QrCode },
];
const OWNER = [
  { href: "/settings/users", label: "Users", icon: Users },
  { href: "/settings/shop", label: "Shop details", icon: Settings },
  { href: "/settings/audit", label: "Audit log", icon: ScrollText },
];

const noSubscribe = () => () => {};

/** True on a Mac (where the shortcut is ⌘K), false elsewhere (Ctrl+K), null while rendering on the server. */
function useIsMac() {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
      return /mac/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent);
    },
    () => null,
  );
}

export function Nav({ user }: { user: { username: string; role: string } }) {
  const pathname = usePathname();
  const isMac = useIsMac();
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  // Scanning moves things and Budget shows the shop's money, so Viewers get neither.
  const main = user.role === "viewer" ? MAIN.filter((l) => l.href !== "/budget") : [MAIN[0], MAIN[1], { href: "/scan", label: "Scan", icon: ScanLine }, ...MAIN.slice(2)];
  const links = [...main, ...(user.role === "owner" ? OWNER : [])];

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r border-line bg-panel px-3 py-4 md:flex">
        <Link href="/" className="mb-4 flex items-center gap-2 px-2 text-[15px] font-semibold">
          <span className="size-2.5 rounded-[3px] bg-acc" /> TIMS
        </Link>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("tims:search"))}
          className="mb-3 flex min-h-10 items-center justify-between rounded-lg border border-line bg-win px-3 text-[13px] text-mute hover:text-ink"
        >
          <span className="flex items-center gap-2">
            <Search className="size-3.5" aria-hidden /> Search
          </span>
          {/* Empty until the browser says which it is, so a Windows user never sees ⌘ flash up. */}
          <kbd className="font-mono text-[12px]" aria-label={isMac === null ? undefined : isMac ? "Command K" : "Control K"}>
            {isMac === null ? "" : isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        </button>
        <nav className="grid gap-0.5 text-[14px]">
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              className={cx("flex min-h-10 items-center gap-2.5 rounded-lg px-2.5", active(href) ? "bg-win font-medium text-ink shadow-[0_0_0_1px_var(--line)]" : "text-mute hover:text-ink")}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto grid gap-1 border-t border-line pt-3 text-[13px]">
          <Link href="/account" className={cx("flex min-h-10 items-center gap-2 rounded-lg px-2.5", active("/account") ? "bg-win text-ink" : "text-mute hover:text-ink")}>
            <Shield className="size-4" aria-hidden /> {user.username}
            <span className="ml-auto text-[12px] capitalize">{user.role}</span>
          </Link>
          <form action={signOutAction}>
            <button className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-mute hover:text-ink">
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Phone top bar */}
      <header className="no-print sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="size-2.5 rounded-[3px] bg-acc" /> TIMS
          </Link>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Search" onClick={() => window.dispatchEvent(new Event("tims:search"))} className="grid size-11 place-items-center rounded-lg text-mute">
              <Search className="size-5" />
            </button>
            <Link href="/account" aria-label="Account" className="grid size-11 place-items-center rounded-lg text-mute">
              <Shield className="size-5" />
            </Link>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 text-[14px]">
          {links.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} className={cx("flex-none rounded-lg px-3 py-2", active(href) ? "bg-panel font-medium" : "text-mute")}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
    </>
  );
}
