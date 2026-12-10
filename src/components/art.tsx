/** Category drawings, shown wherever an Item has no photo yet. Shared gradients live in <ArtDefs/>. */
export type ArtKind = "console" | "console_dark" | "handheld" | "laptop" | "board" | "drive" | "psu" | "chip" | "module" | "shell" | "box" | "tool" | "phone" | "tablet";

export function ArtDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <linearGradient id="g-white" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#d9dddc" /></linearGradient>
        <linearGradient id="g-dark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a3f45" /><stop offset="1" stopColor="#16181b" /></linearGradient>
        <linearGradient id="g-pcb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3a9461" /><stop offset="1" stopColor="#1f5e3a" /></linearGradient>
        <linearGradient id="g-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#eef0f0" /><stop offset=".5" stopColor="#c4c9c8" /><stop offset="1" stopColor="#a7adab" /></linearGradient>
        <linearGradient id="g-teal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6cc2b6" /><stop offset="1" stopColor="#2f7f76" /></linearGradient>
        <linearGradient id="g-chip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#363c3a" /><stop offset="1" stopColor="#141716" /></linearGradient>
        <linearGradient id="g-screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5b8fc0" /><stop offset="1" stopColor="#253f63" /></linearGradient>
        <linearGradient id="g-card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d9b98a" /><stop offset="1" stopColor="#b48c5a" /></linearGradient>
        <radialGradient id="g-disc" cx=".4" cy=".35" r=".7"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#d6dbe0" /><stop offset=".8" stopColor="#c9d6e6" /><stop offset="1" stopColor="#e7d7ea" /></radialGradient>
      </defs>
    </svg>
  );
}

function Shadow({ cx = 32, cy = 44.5, rx = 25, o = 0.16 }) {
  return <ellipse cx={cx} cy={cy} rx={rx} ry="2.2" fill="#000" opacity={o} />;
}

const PIECES: Record<ArtKind, React.ReactNode> = {
  console: (
    <>
      <Shadow />
      <rect x="8" y="8" width="48" height="35" rx="4.5" fill="url(#g-white)" stroke="#b9bfbd" strokeWidth=".6" />
      <path d="M50 8.5h1.5a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4H50z" fill="#000" opacity=".07" />
      <rect x="10" y="9.2" width="44" height="1.4" rx=".7" fill="#fff" />
      <rect x="14" y="18" width="33" height="4" rx="2" fill="#2d3230" />
      <rect x="15" y="19.2" width="31" height="1.2" rx=".6" fill="#7dd3fc" opacity=".9" />
      <rect x="13" y="30" width="12" height="7" rx="1.5" fill="#e4e7e6" stroke="#c4c9c7" strokeWidth=".5" />
      <circle cx="46" cy="33.5" r="2.6" fill="#eceeee" stroke="#b9bfbd" strokeWidth=".6" />
      <circle cx="46" cy="33.5" r=".9" fill="#22c55e" />
    </>
  ),
  console_dark: (
    <>
      <Shadow cy={42.5} rx={26} o={0.2} />
      <rect x="6" y="13" width="52" height="27" rx="3.5" fill="url(#g-dark)" />
      <rect x="7" y="13.6" width="50" height="1.2" rx=".6" fill="#6b7178" />
      <path d="M10 31h28M10 33.5h28M10 36h28" stroke="#0c0d0f" strokeWidth=".7" />
      <rect x="11" y="21" width="28" height="3" rx="1.5" fill="#0b0c0d" />
      <circle cx="49" cy="26" r="5" fill="#2a2e33" stroke="#4a5057" strokeWidth=".8" />
      <circle cx="49" cy="26" r="1.7" fill="#22c55e" />
    </>
  ),
  handheld: (
    <>
      <Shadow cy={45.5} rx={14} />
      <rect x="19" y="2" width="26" height="42" rx="3.5" fill="url(#g-teal)" />
      <rect x="20" y="2.6" width="24" height="1" rx=".5" fill="#a9e0d8" />
      <rect x="22" y="6" width="20" height="16" rx="2" fill="#26332f" />
      <rect x="25" y="8.5" width="14" height="11" fill="#9bbd8f" />
      <path d="M25 8.5h14l-14 9z" fill="#fff" opacity=".18" />
      <rect x="24" y="29" width="8" height="2.6" rx=".6" fill="#1f2a27" />
      <rect x="26.7" y="26.3" width="2.6" height="8" rx=".6" fill="#1f2a27" />
      <circle cx="37" cy="31.5" r="2" fill="#7b1f4a" />
      <circle cx="40.5" cy="28.5" r="2" fill="#7b1f4a" />
    </>
  ),
  laptop: (
    <>
      <Shadow cy={44} rx={28} o={0.18} />
      <rect x="11" y="5" width="42" height="29" rx="2" fill="url(#g-dark)" />
      <rect x="14" y="8" width="36" height="23" fill="url(#g-screen)" />
      <path d="M14 8h20L14 22z" fill="#fff" opacity=".12" />
      <path d="M5 35h54l-4 7H9z" fill="#2c3035" />
      <rect x="13" y="37" width="38" height="1.2" rx=".6" fill="#15171a" />
      <rect x="15" y="39.2" width="34" height="1.2" rx=".6" fill="#15171a" />
    </>
  ),
  board: (
    <>
      <Shadow rx={26} o={0.14} />
      <rect x="5" y="5" width="54" height="38" rx="3" fill="url(#g-pcb)" />
      <path d="M9 32h13l4-4h8M30 9v7h13M45 20h9M9 14h3v10M48 30v8M36 38h8" stroke="#69bb88" strokeWidth=".6" fill="none" opacity=".8" />
      <rect x="12" y="12" width="15" height="15" rx="1" fill="url(#g-chip)" />
      <rect x="33" y="10" width="17" height="8" rx="1" fill="url(#g-chip)" />
      <rect x="35" y="23" width="11" height="11" rx="1" fill="url(#g-metal)" />
      <rect x="50" y="23" width="4" height="6" fill="#c4c9c8" />
      <ellipse cx="52" cy="23" rx="2" ry=".9" fill="#eef0f0" />
      {[11, 15, 19, 23, 27].map((x) => (
        <rect key={x} x={x} y="39" width="2.6" height="4" fill="#e0b23c" />
      ))}
    </>
  ),
  drive: (
    <>
      <Shadow rx={25} o={0.14} />
      <rect x="7" y="7" width="50" height="36" rx="3" fill="url(#g-metal)" stroke="#9aa19f" strokeWidth=".5" />
      <circle cx="29" cy="25" r="13" fill="url(#g-disc)" stroke="#a6aeb3" strokeWidth=".5" />
      <circle cx="29" cy="25" r="9" fill="none" stroke="#fff" strokeWidth=".6" opacity=".7" />
      <circle cx="29" cy="25" r="4" fill="#d9dde0" stroke="#9aa19f" strokeWidth=".5" />
      <circle cx="29" cy="25" r="1.5" fill="#6f7774" />
      <rect x="45" y="13" width="6" height="24" rx="1" fill="#8e9693" />
    </>
  ),
  psu: (
    <>
      <Shadow cx={29} cy={41} rx={22} o={0.18} />
      <rect x="8" y="13" width="40" height="26" rx="4" fill="url(#g-dark)" />
      <rect x="13" y="21" width="20" height="12" rx="1" fill="#eceeed" />
      <rect x="15" y="23.5" width="12" height="1" fill="#9aa19e" />
      <rect x="15" y="26" width="16" height="1" fill="#9aa19e" />
      <path d="M48 26c7 0 8-12 11-14" stroke="#23262a" strokeWidth="3" fill="none" strokeLinecap="round" />
    </>
  ),
  chip: (
    <>
      <Shadow cy={43} rx={18} o={0.15} />
      {[11, 17, 23, 29, 35].map((y) => (
        <g key={y}>
          <rect x="11" y={y} width="8" height="2.4" rx=".6" fill="url(#g-metal)" />
          <rect x="45" y={y} width="8" height="2.4" rx=".6" fill="url(#g-metal)" />
        </g>
      ))}
      <rect x="17" y="7" width="30" height="34" rx="2" fill="url(#g-chip)" />
      <circle cx="22" cy="13" r="1.8" fill="#0b0d0c" stroke="#4b524f" strokeWidth=".4" />
      <rect x="22" y="22" width="20" height="1.6" rx=".8" fill="#7a827f" />
      <rect x="22" y="26" width="14" height="1.6" rx=".8" fill="#7a827f" />
    </>
  ),
  module: (
    <>
      <Shadow cy={41} rx={22} o={0.14} />
      <rect x="10" y="12" width="44" height="26" rx="2" fill="url(#g-pcb)" />
      <rect x="14" y="16" width="22" height="18" rx="1" fill="url(#g-metal)" stroke="#8f9795" strokeWidth=".5" />
      <path d="M40 18h10v4h-7v4h7v4h-7" stroke="#e0b23c" strokeWidth="1.6" fill="none" />
    </>
  ),
  shell: (
    <>
      <Shadow o={0.14} />
      <rect x="8" y="8" width="48" height="35" rx="4.5" fill="url(#g-white)" stroke="#b9bfbd" strokeWidth=".6" />
      <rect x="12" y="12" width="40" height="27" rx="2.5" fill="#cfd4d2" />
      <circle cx="40" cy="26" r="9" fill="#2d3230" />
      {[0, 72, 144, 216, 288].map((r) => (
        <path key={r} d="M40 26l1-8a8 8 0 0 1 4 2z" fill="#555d5a" transform={`rotate(${r} 40 26)`} />
      ))}
      <circle cx="40" cy="26" r="2.6" fill="#8a918e" />
    </>
  ),
  tool: (
    <>
      <Shadow cy={44} rx={22} />
      {/* A wrench and a screwdriver, crossed. */}
      <g transform="rotate(-38 32 24)">
        <rect x="12" y="21.5" width="34" height="5" rx="2.5" fill="url(#g-metal)" stroke="#9aa09e" strokeWidth=".5" />
        <path d="M46 17.5a7 7 0 1 1 0 13l2.2-3.6h3.2l1.6-2.9-1.6-2.9h-3.2z" fill="url(#g-metal)" stroke="#9aa09e" strokeWidth=".5" />
        <circle cx="15" cy="24" r="1.4" fill="#8a918e" />
      </g>
      <g transform="rotate(38 32 24)">
        <rect x="31" y="22.6" width="20" height="2.8" rx="1" fill="#c4c9c8" stroke="#9aa09e" strokeWidth=".4" />
        <path d="M51 22.6l3.5 1.4-3.5 1.4z" fill="#8a918e" />
        <rect x="11" y="20" width="21" height="8" rx="3.5" fill="url(#g-teal)" />
        <path d="M14 21.6h15M14 24h15M14 26.4h15" stroke="#2f7f76" strokeWidth=".6" opacity=".7" />
        <rect x="12" y="20.6" width="19" height="1" rx=".5" fill="#a9e0d8" />
      </g>
    </>
  ),
  phone: (
    <>
      <Shadow cy={45} rx={13} />
      <rect x="21" y="3" width="22" height="41" rx="4" fill="url(#g-dark)" />
      <rect x="23" y="6" width="18" height="35" rx="2.2" fill="url(#g-screen)" />
      <rect x="29" y="4.2" width="6" height="1" rx=".5" fill="#0b0d0c" />
      <path d="M25 9l12 0" stroke="#8fb5da" strokeWidth=".8" opacity=".5" />
    </>
  ),
  tablet: (
    <>
      <Shadow cy={44.5} rx={22} />
      <rect x="9" y="7" width="46" height="36" rx="3.5" fill="url(#g-dark)" />
      <rect x="12" y="10" width="40" height="30" rx="1.6" fill="url(#g-screen)" />
      <circle cx="32" cy="8.5" r=".7" fill="#0b0d0c" />
      <path d="M15 13l14 0" stroke="#8fb5da" strokeWidth=".8" opacity=".5" />
    </>
  ),
  box: (
    <>
      <Shadow cy={44} rx={22} />
      <path d="M12 16l20-8 20 8v22l-20 7-20-7z" fill="url(#g-card)" />
      <path d="M12 16l20 7 20-7M32 23v22" stroke="#8f6c3e" strokeWidth=".8" fill="none" />
      <path d="M22 12l20 7.5v6" stroke="#f3e3c6" strokeWidth="2.4" fill="none" opacity=".8" />
    </>
  ),
};

export function Art({ kind, className, title }: { kind: ArtKind | string | null | undefined; className?: string; title?: string }) {
  const k = (kind && kind in PIECES ? kind : "box") as ArtKind;
  return (
    <svg viewBox="0 0 64 48" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {PIECES[k]}
    </svg>
  );
}
