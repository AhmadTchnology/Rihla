export function Logo({ variant, height = 46 }: { variant: 'color' | 'white'; height?: number }) {
  return (
    <span className="logo" data-variant={variant} style={{ lineHeight: 0 }}>
      <svg viewBox="56 20 348 186" style={{ height }} role="img" aria-label="رحلة Rihla">
        <rect className="a" x="84" y="88" width="232" height="24" />
        <rect className="a" x="334" y="88" width="56" height="24" />
        <path className="a" fillRule="evenodd" d="M84 64h54v48H84zM102 80v16h18V80z" />
        <rect className="b" x="334" y="112" width="24" height="44" />
        <rect className="b" x="292" y="112" width="24" height="38" />
        <rect className="b" x="240" y="126" width="76" height="24" />
        <rect className="b" x="176" y="30" width="24" height="82" />
        <rect className="c" x="176" y="88" width="24" height="24" />
        <circle className="b" cx="100" cy="42" r="8" />
        <circle className="b" cx="124" cy="42" r="8" />
        <text x="232" y="190" textAnchor="middle" fontSize="30" fontWeight="700" letterSpacing="7" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>RIHLA</text>
      </svg>
    </span>
  );
}
