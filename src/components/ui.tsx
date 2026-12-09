import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-ink text-bg hover:opacity-90",
  secondary: "border border-line bg-win hover:bg-panel",
  ghost: "hover:bg-panel text-mute hover:text-ink",
  danger: "bg-redbg text-red hover:opacity-90",
};
const BTN_BASE = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-semibold transition disabled:opacity-50";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: BtnVariant }) {
  return <button {...p} className={cx(BTN_BASE, BTN[variant], className)} />;
}

/** A file download styled as a button. A plain link, so it's never prefetched (each export is audited). */
export function DownloadLink({ variant = "secondary", className, ...p }: ComponentProps<"a"> & { variant?: BtnVariant }) {
  return <a download {...p} className={cx(BTN_BASE, BTN[variant], className)} />;
}

export function ButtonLink({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: BtnVariant }) {
  return <Link {...p} className={cx(BTN_BASE, BTN[variant], className)} />;
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: ReactNode; children: ReactNode }) {
  return (
    // content-start: when a neighbour in the row is taller (it has a hint), this field is stretched to
    // match. Without it the grid shares the extra height between its rows and the box drops lower.
    <div className="grid content-start gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
      {hint ? <p className="text-[13px] text-mute">{hint}</p> : null}
    </div>
  );
}

// One field shape everywhere: 44 px tall single-line fields (a comfortable tap target), a modest
// radius, and the same height for text, number, date and select fields so rows line up.
const FIELD = "w-full rounded-lg border border-line bg-bg px-3 text-base outline-none transition focus:border-acc";
export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input {...p} className={cx(FIELD, "h-11", className)} />;
}
export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select {...p} className={cx(FIELD, "field-select h-11 appearance-none", className)} />;
}
export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea {...p} className={cx(FIELD, "min-h-24 py-2.5", className)} />;
}

export function Card({ title, aside, className, children }: { title?: ReactNode; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-win p-4", className)}>
      {title ? (
        <h2 className="mb-3 flex items-baseline justify-between gap-2 text-[14px] font-semibold">
          <span>{title}</span>
          {aside ? <span className="font-normal text-mute">{aside}</span> : null}
        </h2>
      ) : null}
      {children}
    </section>
  );
}

export type Tone = "ok" | "tst" | "bad" | "tr" | "neu";
const TONE: Record<Tone, string> = {
  ok: "text-acc bg-accbg",
  tst: "text-amb bg-ambbg",
  bad: "text-red bg-redbg",
  tr: "text-blu bg-blubg",
  neu: "text-mute bg-panel",
};
export function Pill({ tone = "neu", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12.5px] font-medium", TONE[tone], className)}>
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function Alert({ tone = "bad", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cx("rounded-xl px-3 py-2 text-[14px]", TONE[tone])}>
      {children}
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {sub ? <p className="mt-1 text-[14px] text-mute">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Empty({ art, title, children }: { art?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-3 rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      {art}
      <h3 className="text-[17px] font-semibold">{title}</h3>
      {children ? <div className="max-w-md text-[14px] text-mute">{children}</div> : null}
    </div>
  );
}
