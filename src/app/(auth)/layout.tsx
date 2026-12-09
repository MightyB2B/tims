import { Art } from "@/components/art";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="grid w-full max-w-[920px] gap-4 md:grid-cols-[1.1fr_1fr]">
        <div className="studio relative hidden min-h-[440px] overflow-hidden rounded-3xl border border-line md:flex md:flex-col" aria-hidden="true">
          <div className="relative flex-1">
            <Art kind="console_dark" className="art-shadow absolute left-[6%] top-[46%] w-[46%]" />
            <Art kind="drive" className="art-shadow absolute left-[44%] top-[52%] w-[40%]" />
            <Art kind="console" className="art-shadow absolute left-[18%] top-[16%] w-[42%]" />
            <Art kind="handheld" className="art-shadow absolute left-[66%] top-[12%] w-[26%]" />
            <Art kind="chip" className="art-shadow absolute left-[58%] top-[34%] w-[24%]" />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-win px-4 py-3.5 text-[14px] text-mute">
            <span className="size-2.5 rounded-[3px] bg-acc" />
            <b className="text-ink">TIMS</b>
            <span>Tech Inventory Management System</span>
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-win p-6 sm:p-8">{children}</div>
      </div>
    </main>
  );
}
