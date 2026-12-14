import { useState } from 'react';
import { useApp } from '../state/AppContext';
import { SIGNAL_FILTERS } from '../data/uaeData';
import { anyConstraint, matchNews } from '../lib/filters';
import { useData } from '../state/DataContext';
import { useWorld } from '../state/WorldContext';
import { useLang, type StringKey } from '../i18n';

const LS_OPEN = 'wmLensOpen';

// Signal Lens: news-tag filters in a collapsible panel (closed by default; the
// open/closed choice is remembered). The header shows how many are active.
export function FilterBar() {
  const { filters, toggleFilter, clearFilters, query, region } = useApp();
  const { t } = useLang();
  const [open, setOpen] = useState(() => {
    try {
      // Short or narrow screens start collapsed so the lens never covers the globe or Live Layers.
      if (window.matchMedia('(max-height: 860px), (max-width: 900px)').matches) return false;
      return localStorage.getItem(LS_OPEN) === '1';
    } catch {
      return false;
    }
  });
  const active = SIGNAL_FILTERS.filter((f) => filters[f.key]).length;
  const { news } = useData();
  const { isoForName, byIso3 } = useWorld();
  // Same matching as the Business & Markets list (search, region and tags).
  const matching = news.filter((n) =>
    matchNews(n, { query, region, filters }, (name) => {
      const iso = isoForName(name);
      return iso ? byIso3[iso]?.region : undefined;
    }),
  ).length;
  const showClear = anyConstraint({ filters, query, region });

  const toggleOpen = () =>
    setOpen((o) => {
      try {
        localStorage.setItem(LS_OPEN, o ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !o;
    });

  return (
    <div className="lyr glass lens">
      <button className="lyr-hd" onClick={toggleOpen} aria-expanded={open} aria-controls="lens-list">
        <span>{t('lens.title')}</span>
        {active > 0 && <span className="lyr-n">{active}</span>}
        <span className="lyr-caret">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="lens-list" id="lens-list">
          <div className="lens-note">
            {t('lens.note')}
            {showClear ? ` · ${t('lens.match', { m: matching, n: news.length })}` : ''}
          </div>
          {SIGNAL_FILTERS.map((f) => (
            <button
              key={f.key}
              className={`fpill ${filters[f.key] ? 'on' : ''}`}
              onClick={() => toggleFilter(f.key)}
              aria-pressed={!!filters[f.key]}
            >
              <span className="fdotk" />
              {t(`lens.${f.key}` as StringKey)}
            </button>
          ))}
          {showClear && (
            <button className="fclear" onClick={clearFilters}>
              {t('lens.clear')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
