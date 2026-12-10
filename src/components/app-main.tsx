"use client";

import { usePathname } from "next/navigation";

/** Pages that use the whole window instead of the reading column. The pipeline board has seven lanes. */
export function isWidePath(pathname: string) {
  return pathname === "/pipeline" || pathname.startsWith("/pipeline/");
}

/**
 * The page column. It reads the path here, on the client, because the shared (app) layout
 * doesn't re-render on client-side navigation: a width chosen there would stick to whichever
 * page was loaded first.
 */
export function AppMain({ children }: { children: React.ReactNode }) {
  const wide = isWidePath(usePathname());
  return <main className={`mx-auto w-full ${wide ? "max-w-none" : "max-w-[1240px]"} px-4 pb-16 pt-6 md:px-8 md:pt-8`}>{children}</main>;
}
