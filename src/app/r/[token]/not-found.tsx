import { Art } from "@/components/art";

/** Every bad link looks the same: unknown, expired, reset or mistyped. */
export default function StatusLinkNotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="grid max-w-sm justify-items-center gap-3">
        <Art kind="phone" className="art-shadow w-20" />
        <h1 className="text-[24px] font-bold tracking-tight">This link isn&apos;t working</h1>
        <p className="text-[15px] text-mute">It may have expired after your repair was collected, or the shop may have printed you a new receipt. Call the shop and quote the repair number on your receipt.</p>
      </div>
    </main>
  );
}
