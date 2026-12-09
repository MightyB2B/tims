"use client";

import { Art } from "@/components/art";

/** One generic error page: no stack traces or internals reach the browser. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-[60dvh] place-items-center px-4 text-center">
      <div className="grid justify-items-center gap-3">
        <Art kind="psu" className="art-shadow w-28" />
        <h1 className="text-[24px] font-bold tracking-tight">Something went wrong</h1>
        <p className="max-w-sm text-[15px] text-mute">Nothing was half-saved. Try again, and if it keeps happening, check the server log.</p>
        <button type="button" onClick={reset} className="min-h-11 rounded-xl bg-ink px-4 font-semibold text-bg">
          Try again
        </button>
      </div>
    </main>
  );
}
