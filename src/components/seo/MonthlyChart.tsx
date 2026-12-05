const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Twelve bars, one per month, as plain SVG (no script): flashes per km² in each month. */
export function MonthlyChart({ values, peak, label }: { values: number[]; peak: number; label: string }) {
  const W = 720, H = 220, top = 22, bottom = 26, gap = 10;
  const max = Math.max(...values, 1e-9);
  const bw = (W - gap * 11) / 12;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mt-5 h-auto w-full">
      <line x1={0} x2={W} y1={H - bottom + 0.5} y2={H - bottom + 0.5} stroke="rgb(255 255 255 / 0.15)" />
      {values.map((v, i) => {
        const h = Math.max(1.5, ((H - top - bottom) * v) / max);
        const x = i * (bw + gap);
        const y = H - bottom - h;
        const hot = i === peak;
        return (
          <g key={i}>
            <rect x={x} y={y} width={bw} height={h} fill={hot ? "#ff7a1a" : "rgb(255 178 122 / 0.45)"} />
            <text x={x + bw / 2} y={y - 6} textAnchor="middle" fontSize="12" fill={hot ? "#ffb27a" : "#7c8794"} fontFamily="ui-monospace, monospace">
              {v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.01 ? v.toFixed(2) : "0"}
            </text>
            <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="12" fill={hot ? "#e6ecf2" : "#7c8794"} fontFamily="ui-monospace, monospace">
              {SHORT[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
