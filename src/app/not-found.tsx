import Link from "next/link";
import { Art } from "@/components/art";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="grid justify-items-center gap-3">
        <Art kind="box" className="art-shadow w-28" />
        <h1 className="text-[24px] font-bold tracking-tight">Not found</h1>
        <p className="text-[15px] text-mute">That page, item or location doesn&apos;t exist.</p>
        <Link href="/" className="font-medium text-acc">
          Go home
        </Link>
      </div>
    </main>
  );
}
