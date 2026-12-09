/** Drawings for each kind of location, in the same 64 × 48 frame and gradients as the category art. */

function Shadow({ cy = 44.5, rx = 25 }) {
  return <ellipse cx="32" cy={cy} rx={rx} ry="2.2" fill="#000" opacity=".16" />;
}

const PIECES: Record<string, React.ReactNode> = {
  room: (
    <>
      <Shadow rx={26} />
      <path d="M8 22L32 6l24 16v21H8z" fill="url(#g-white)" stroke="#b9bfbd" strokeWidth=".6" />
      <path d="M5 23.5L32 5.5l27 18" stroke="#8a918e" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="27" y="27" width="10" height="16" rx="1" fill="#c9a274" />
      <circle cx="35" cy="35.5" r=".9" fill="#6b4f2c" />
      <rect x="13" y="26" width="9" height="7" rx="1" fill="url(#g-screen)" opacity=".8" />
      <rect x="42" y="26" width="9" height="7" rx="1" fill="url(#g-screen)" opacity=".8" />
    </>
  ),
  shelving: (
    <>
      <Shadow />
      <rect x="10" y="4" width="2.6" height="40" rx="1" fill="#8a918e" />
      <rect x="51.4" y="4" width="2.6" height="40" rx="1" fill="#8a918e" />
      {[13, 26, 39].map((y) => (
        <rect key={y} x="9" y={y} width="46" height="2.4" rx=".8" fill="url(#g-metal)" stroke="#9aa09e" strokeWidth=".4" />
      ))}
      <rect x="15" y="5" width="10" height="8" rx="1" fill="url(#g-card)" />
      <rect x="35" y="7" width="13" height="6" rx="1" fill="url(#g-teal)" />
      <rect x="16" y="19" width="16" height="7" rx="1" fill="url(#g-card)" />
      <rect x="38" y="31" width="11" height="8" rx="1" fill="url(#g-card)" />
    </>
  ),
  shelf: (
    <>
      <Shadow cy={40} rx={24} />
      <rect x="7" y="28" width="50" height="3.2" rx="1" fill="url(#g-metal)" stroke="#9aa09e" strokeWidth=".5" />
      <path d="M13 31.2v6l5-6M51 31.2v6l-5-6" stroke="#8a918e" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
      <rect x="14" y="17" width="13" height="11" rx="1.2" fill="url(#g-card)" />
      <rect x="31" y="20" width="18" height="8" rx="1.2" fill="url(#g-teal)" />
    </>
  ),
  drawer: (
    <>
      <Shadow />
      <rect x="10" y="8" width="44" height="35" rx="3" fill="url(#g-white)" stroke="#b9bfbd" strokeWidth=".6" />
      {[11, 22.5, 34].map((y) => (
        <g key={y}>
          <rect x="13" y={y} width="38" height="8" rx="1.5" fill="#eceeee" stroke="#c4c9c7" strokeWidth=".5" />
          <rect x="27" y={y + 3.2} width="10" height="1.8" rx=".9" fill="#8a918e" />
        </g>
      ))}
    </>
  ),
  other: (
    <>
      <Shadow rx={27} />
      <rect x="6" y="18" width="52" height="4" rx="1.2" fill="url(#g-card)" />
      <rect x="10" y="22" width="3" height="21" fill="#8a918e" />
      <rect x="51" y="22" width="3" height="21" fill="#8a918e" />
      <rect x="16" y="12" width="14" height="6" rx="1" fill="url(#g-pcb)" />
      <rect x="36" y="10" width="10" height="8" rx="1" fill="url(#g-dark)" />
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
  bin: (
    <>
      <Shadow cy={44} rx={22} />
      <path d="M10 14h44l-4 29H14z" fill="url(#g-screen)" />
      <path d="M8 12h48v4H8z" fill="#3c6797" />
      <path d="M10 14h44" stroke="#9cc0e6" strokeWidth=".8" />
      <rect x="25" y="25" width="14" height="7" rx="1" fill="#fff" opacity=".85" />
    </>
  ),
  tote: (
    <>
      <Shadow cy={44.5} rx={24} />
      <path d="M11 17h42l-3 26H14z" fill="url(#g-dark)" />
      <rect x="8" y="11" width="48" height="7" rx="2" fill="#f2c94c" />
      <rect x="8" y="16.2" width="48" height="1.8" fill="#000" opacity=".15" />
      <rect x="27" y="8.5" width="10" height="3" rx="1.5" fill="#d9ad2b" />
      <rect x="24" y="27" width="16" height="7" rx="1" fill="#fff" opacity=".85" />
    </>
  ),
  bag: (
    <>
      <Shadow cy={44} rx={18} />
      <path d="M16 10h32l-2 33H18z" fill="#c9b1c9" opacity=".9" />
      <path d="M16 10h32v4H16z" fill="#b294b2" />
      <path d="M18 18h28M18 22h28" stroke="#fff" strokeWidth=".6" opacity=".6" />
      <rect x="22" y="27" width="20" height="10" rx="1" fill="url(#g-pcb)" opacity=".9" />
    </>
  ),
};

export function PlaceArt({ kind, className }: { kind: string | null | undefined; className?: string }) {
  return (
    <svg viewBox="0 0 64 48" className={className} aria-hidden="true">
      {PIECES[kind && kind in PIECES ? kind : "other"]}
    </svg>
  );
}
