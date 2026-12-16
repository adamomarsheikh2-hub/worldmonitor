// Lightweight SVG price charts drawn from Yahoo close series — sparklines for
// lists and a fuller area chart (with hover read-out) for index history.
import { useMemo, useState } from 'react';

export function Sparkline({ values, width = 64, height = 20 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <svg width={width} height={height} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`)
    .join(' ');
  const up = values[values.length - 1] >= values[0];
  return (
    <svg width={width} height={height} className="spark" aria-hidden>
      <polyline points={pts} fill="none" stroke={up ? '#46b377' : '#d26a5a'} strokeWidth="1.5" />
    </svg>
  );
}

export function AreaChart({
  closes,
  times,
  height = 150,
  format = (v: number) => v.toFixed(2),
  lang = 'en',
}: {
  closes: number[];
  times: number[];
  height?: number;
  format?: (v: number) => string;
  lang?: string;
}) {
  const W = 600;
  const [hover, setHover] = useState<number | null>(null);
  const geo = useMemo(() => {
    if (closes.length < 2) return null;
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = max - min || 1;
    const x = (i: number) => (i / (closes.length - 1)) * W;
    const y = (v: number) => height - 6 - ((v - min) / span) * (height - 16);
    const line = closes.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    return { x, y, line, area: `0,${height} ${line} ${W},${height}`, min, max };
  }, [closes, height]);

  if (!geo) return null;
  const up = closes[closes.length - 1] >= closes[0];
  const color = up ? '#46b377' : '#d26a5a';
  const hi = hover ?? closes.length - 1;
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { day: 'numeric', month: 'short', year: '2-digit' });

  return (
    <div className="achart">
      <div className="achart-read">
        <strong>{format(closes[hi])}</strong> <span>{times[hi] ? date(times[hi]) : ''}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="achart-svg"
        style={{ touchAction: 'pan-y' }}
        onPointerMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (closes.length - 1));
          setHover(Math.max(0, Math.min(closes.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={`ag-${up ? 'u' : 'd'}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={geo.area} fill={`url(#ag-${up ? 'u' : 'd'})`} />
        <polyline points={geo.line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {hover != null && (
          <>
            <line x1={geo.x(hover)} x2={geo.x(hover)} y1="0" y2={height} stroke="var(--faint)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <circle cx={geo.x(hover)} cy={geo.y(closes[hover])} r="4" fill={color} />
          </>
        )}
      </svg>
      <div className="achart-axis">
        <span>{times[0] ? date(times[0]) : ''}</span>
        <span>
          {format(geo.min)} – {format(geo.max)}
        </span>
        <span>{times[times.length - 1] ? date(times[times.length - 1]) : ''}</span>
      </div>
    </div>
  );
}
