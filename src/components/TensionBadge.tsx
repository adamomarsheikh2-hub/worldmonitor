// World Tension: a single 0-100 reading with a 1-5 level, plus a breakdown of
// what is driving it (click a driver to open that country).
import { useEffect, useRef, useState } from 'react';
import { useWorld } from '../state/WorldContext';
import { useApp } from '../state/AppContext';
import { TENSION_COLORS, ago } from '../services/world';

export function TensionBadge() {
  const { tension } = useWorld();
  const { openPanel } = useApp();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>('conflict');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const loading = !tension || tension.coverage.swept === 0;
  const color = tension ? TENSION_COLORS[tension.level - 1] : 'var(--faint)';

  return (
    <div className="tension" ref={ref}>
      <button
        className="tension-btn"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={
          tension ? `World tension ${tension.score} of 100, ${tension.label}. Open the breakdown.` : 'World tension loading'
        }
      >
        <span className="tension-lvl" style={{ background: color }}>
          {loading ? '·' : tension!.level}
        </span>
        <span className="tension-txt">
          <span className="tension-k">World tension</span>
          <span className="tension-v">
            {loading ? (
              'Sweeping…'
            ) : (
              <>
                {tension!.score}
                <span className="tension-bars">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <span key={i} style={{ background: i <= tension!.level ? color : undefined }} />
                  ))}
                </span>
                <span style={{ color }}>{tension!.label}</span>
              </>
            )}
          </span>
        </span>
      </button>

      {open && tension && (
        <div className="tension-pop glass">
          <div className="tp-hd">
            <span>World tension</span>
            {tension.updatedAt && <span className="tp-faint">as of {ago(tension.updatedAt)}</span>}
          </div>
          <div className="tp-score">
            <span className="tension-lvl lg" style={{ background: color }}>
              {tension.level}
            </span>
            <div>
              <div className="tp-big">
                {tension.score}
                <span className="tp-faint">/100</span> <span style={{ color }}>{tension.label}</span>
              </div>
              <div className="tp-faint">Level 1 is calm, 5 is critical</div>
            </div>
          </div>
          <div className="tp-meter">
            <div style={{ width: `${tension.score}%`, background: color }} />
          </div>

          <div className="tp-sub">What is driving it</div>
          {tension.components.map((c) => (
            <div className="tp-comp" key={c.key}>
              <button className="tp-comp-hd" onClick={() => setExpanded(expanded === c.key ? null : c.key)}>
                <span className="tp-caret">{expanded === c.key ? '▾' : '▸'}</span>
                <span>{c.label}</span>
                <span className="tp-comp-v">{c.value}</span>
              </button>
              {expanded === c.key && (
                <div className="tp-comp-body">
                  <div className="tp-faint">{c.detail}</div>
                  {c.drivers.map((d) => (
                    <button
                      className="tp-driver"
                      key={d.iso3}
                      onClick={() => {
                        openPanel(d.iso3);
                        setOpen(false);
                      }}
                    >
                      <span>{d.name}</span>
                      <span className="tp-driver-v" style={{ color: TENSION_COLORS[Math.min(4, Math.floor(d.score / 20))] }}>
                        {d.score}
                      </span>
                      {d.weight > 1 && <span className="tp-faint">×{d.weight}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div className="tp-foot">
            A 0–100 read on how close the world is to wider conflict, from news coverage of {tension.coverage.swept} of{' '}
            {tension.coverage.total} countries. Refreshes every 45 minutes.
          </div>
        </div>
      )}
    </div>
  );
}
