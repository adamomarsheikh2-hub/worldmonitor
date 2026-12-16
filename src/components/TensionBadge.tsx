// World Tension: a single 0-100 reading with a 1-5 level, plus a breakdown of
// what is driving it (click a driver to open that country).
import { useEffect, useRef, useState } from 'react';
import { useWorld } from '../state/WorldContext';
import { useApp } from '../state/AppContext';
import { TENSION_COLORS } from '../services/world';
import { useLang, type StringKey } from '../i18n';
import { useTerm } from '../lib/terms';

export function TensionBadge() {
  const { tension } = useWorld();
  const label = (l: string) => t(`tension.${l}` as StringKey);
  const { openPanel } = useApp();
  const { t, ago, cname, num } = useLang();
  const term = useTerm();
  const { byIso3 } = useWorld();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>('conflict');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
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
          tension ? t('tension.aria', { score: tension.score, label: label(tension.label) }) : t('tension.ariaLoading')
        }
      >
        <span className="tension-lvl" style={{ background: color }}>
          {loading ? '·' : tension!.level}
        </span>
        <span className="tension-txt">
          <span className="tension-k">{t('tension.title')}</span>
          <span className="tension-v">
            {loading ? (
              t('tension.sweeping')
            ) : (
              <>
                {tension!.score}
                <span className="tension-bars">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <span key={i} style={{ background: i <= tension!.level ? color : undefined }} />
                  ))}
                </span>
                <span style={{ color }}>{label(tension!.label)}</span>
              </>
            )}
          </span>
        </span>
      </button>

      {open && tension && (
        <div className="tension-pop glass">
          <div className="tp-hd">
            <span>{t('tension.title')}</span>
            {tension.updatedAt && (
              <span className="tp-faint">
                {t('tension.asOf')} {ago(tension.updatedAt)}
              </span>
            )}
          </div>
          <div className="tp-score">
            <span className="tension-lvl lg" style={{ background: color }}>
              {tension.level}
            </span>
            <div>
              <div className="tp-big">
                {tension.score}
                <span className="tp-faint">/100</span> <span style={{ color }}>{label(tension.label)}</span>
              </div>
              <div className="tp-faint">{t('tension.scale')}</div>
            </div>
          </div>
          <div className="tp-meter">
            <div style={{ width: `${tension.score}%`, background: color }} />
          </div>

          <div className="tp-sub">{t('tension.driving')}</div>
          {tension.components.map((c) => (
            <div className="tp-comp" key={c.key}>
              <button className="tp-comp-hd" onClick={() => setExpanded(expanded === c.key ? null : c.key)}>
                <span className="tp-caret">{expanded === c.key ? '▾' : '▸'}</span>
                <span>{t(`tension.${c.key}` as StringKey)}</span>
                <span className="tp-comp-v">{c.value}</span>
              </button>
              {expanded === c.key && (
                <div className="tp-comp-body">
                  <div className="tp-faint">{term(c.detail)}</div>
                  {c.drivers.map((d) => (
                    <button
                      className="tp-driver"
                      key={d.iso3}
                      onClick={() => {
                        openPanel(d.iso3);
                        setOpen(false);
                      }}
                    >
                      <span>{cname(byIso3[d.iso3], d.name)}</span>
                      <span className="tp-driver-v" style={{ color: TENSION_COLORS[Math.min(4, Math.floor(d.score / 20))] }}>
                        {d.score}
                      </span>
                      {d.weight > 1 && <span className="tp-faint">×{num(d.weight)}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div className="tp-foot">
            {t('tension.foot', { swept: tension.coverage.swept, total: tension.coverage.total })}
          </div>
        </div>
      )}
    </div>
  );
}
