import { useLang } from '../i18n';

// Parliament seat chart: seats laid out in concentric half-rings, filled left
// to right by party. Falls back to a neutral fill when composition is unknown.
interface Party {
  name: string;
  seats: number;
  color: string;
}

const FALLBACK = ['#6e97de', '#c4544a', '#5f9a78', '#d2b155', '#a77bd6', '#4fb3bf', '#d68a4e', '#8a94a6'];

function layout(n: number): { x: number; y: number; a: number }[] {
  const rows = Math.max(1, Math.min(16, Math.round(Math.sqrt(n / 3.6))));
  const radii = Array.from({ length: rows }, (_, i) => (rows === 1 ? 1 : 0.42 + (0.58 * i) / (rows - 1)));
  const total = radii.reduce((s, r) => s + r, 0);
  const perRow = radii.map((r) => Math.max(1, Math.round((n * r) / total)));
  // Fix rounding drift on the outer row.
  perRow[rows - 1] += n - perRow.reduce((s, k) => s + k, 0);
  const pts: { x: number; y: number; a: number }[] = [];
  radii.forEach((r, i) => {
    const k = perRow[i];
    for (let j = 0; j < k; j++) {
      const a = k === 1 ? Math.PI / 2 : Math.PI - (Math.PI * j) / (k - 1);
      pts.push({ x: r * Math.cos(a), y: -r * Math.sin(a), a });
    }
  });
  return pts.sort((p, q) => q.a - p.a);
}

export function Hemicycle({ seats, parties }: { seats: number; parties: Party[] }) {
  const { t } = useLang();
  const n = Math.min(Math.max(seats, 1), 900);
  const pts = layout(n);
  const rows = Math.max(1, Math.min(16, Math.round(Math.sqrt(n / 3.6))));
  const dot = Math.min(0.045, 0.62 / (rows * 2.1));

  // Very large chambers are drawn at reduced resolution: scale party shares to fit.
  const scale = n / Math.max(seats, 1);
  const colors: string[] = [];
  parties.forEach((p, i) => {
    const k = Math.round(p.seats * scale);
    for (let s = 0; s < k; s++) colors.push(p.color || FALLBACK[i % FALLBACK.length]);
  });

  return (
    <div className="hemi">
      <svg viewBox="-1.08 -1.08 2.16 1.16" className="hemi-svg" role="img" aria-label={`${seats} ${t('cp.seats')}`}>
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={dot} fill={colors[i] ?? 'var(--faint)'} />
        ))}
      </svg>
      {parties.length > 0 && (
        <div className="hemi-legend">
          {parties.map((p, i) => (
            <div className="hemi-row" key={p.name}>
              <span className="hemi-dot" style={{ background: p.color || FALLBACK[i % FALLBACK.length] }} />
              <span className="hemi-name">{p.name}</span>
              <span className="hemi-seats">{p.seats}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
