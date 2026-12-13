import { useState } from 'react';
import { useApp } from '../state/AppContext';
import { SIGNAL_FILTERS } from '../data/uaeData';
import { anyConstraint } from '../lib/filters';

const LS_OPEN = 'wmLensOpen';

// Signal Lens: news-tag filters in a collapsible panel (closed by default; the
// open/closed choice is remembered). The header shows how many are active.
export function FilterBar() {
  const { filters, toggleFilter, clearFilters, query, region } = useApp();
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(LS_OPEN) === '1';
    } catch {
      return false;
    }
  });
  const active = SIGNAL_FILTERS.filter((f) => filters[f.key]).length;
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
        <span>Signal Lens</span>
        {active > 0 && <span className="lyr-n">{active}</span>}
        <span className="lyr-caret">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="lens-list" id="lens-list">
          {SIGNAL_FILTERS.map((f) => (
            <button
              key={f.key}
              className={`fpill ${filters[f.key] ? 'on' : ''}`}
              onClick={() => toggleFilter(f.key)}
              aria-pressed={!!filters[f.key]}
            >
              <span className="fdotk" />
              {f.short}
            </button>
          ))}
          {showClear && (
            <button className="fclear" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}
