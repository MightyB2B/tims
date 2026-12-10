"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Art } from "@/components/art";

type Hit = { kind: string; href: string; title: string; sub: string; art?: string | null; photo?: string | null };
type Group = { kind: string; label: string; hits: Hit[] };

export function SearchPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setGroups([]);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") close();
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("tims:search", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("tims:search", onOpen);
    };
  }, [close]);

  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open || q.trim().length < 1) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        // POST keeps what was typed out of the URL and so out of access logs.
        const res = await fetch("/api/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: q.trim() }), signal: ctrl.signal });
        if (res.ok) {
          setGroups(await res.json());
          setSel(0);
        }
      } catch {
        /* aborted */
      }
    }, 120);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  if (!open) return null;
  const shown = q.trim() ? groups : []; // results from before the box was cleared stay hidden
  const hits = shown.flatMap((g) => g.hits);
  const go = (h?: Hit) => {
    if (!h) return;
    close();
    router.push(h.href);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-start bg-black/40 px-4 pt-[12vh]" onMouseDown={close} role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Search" className="mx-auto w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-win shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 text-mute" aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, hits.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              } else if (e.key === "Enter") go(hits[sel]);
            }}
            placeholder="Search items, orders, tracking, serials, locations…"
            className="min-h-14 flex-1 bg-transparent outline-none"
            aria-label="Search"
          />
          <kbd className="font-mono text-[12px] text-mute">esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {!q ? (
            <li className="px-3 py-4 text-[13px] text-mute">
              Type a name, phone number, tag, serial, IMEI, PO, ticket or order number, or a tracking number. Start with <kbd className="font-mono">c:</kbd>, <kbd className="font-mono">t:</kbd>, <kbd className="font-mono">d:</kbd>, <kbd className="font-mono">po:</kbd>, <kbd className="font-mono">i:</kbd>, <kbd className="font-mono">l:</kbd>, <kbd className="font-mono">tl:</kbd>, <kbd className="font-mono">e:</kbd>, <kbd className="font-mono">m:</kbd> or <kbd className="font-mono">ck:</kbd> to search only customers, repairs, devices, orders, items, locations, tools, expenses, Models or checklists.
            </li>
          ) : null}
          {q && hits.length === 0 ? <li className="px-3 py-6 text-center text-[14px] text-mute">Nothing matches “{q}”.</li> : null}
          {shown.map((g) => (
            <li key={g.kind} role="presentation">
              <p className="px-2 pb-1 pt-2 text-[12px] font-medium text-mute" aria-hidden>
                {g.label}
              </p>
              <ul role="group" aria-label={g.label}>
                {g.hits.map((h) => {
                  const i = hits.indexOf(h);
                  return (
                    <li key={h.href} role="option" aria-selected={i === sel}>
                      <button type="button" onMouseEnter={() => setSel(i)} onClick={() => go(h)} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left ${i === sel ? "bg-panel" : ""}`}>
                        <span className="studio grid size-11 flex-none place-items-center overflow-hidden rounded-lg">
                          {h.photo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={`/photos/${h.photo}?s=t`} alt="" className="size-full object-cover" />
                          ) : (
                            <Art kind={h.art} className="w-9" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium">{h.title}</span>
                          <span className="block truncate text-[12.5px] text-mute">{h.sub}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
