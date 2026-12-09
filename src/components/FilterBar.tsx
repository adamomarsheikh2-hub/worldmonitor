import { useApp } from '../state/AppContext';
import { SIGNAL_FILTERS } from '../data/uaeData';
import { anyConstraint } from '../lib/filters';

export function FilterBar() {
  const { filters, toggleFilter, clearFilters, query, region } = useApp();
  const showClear = anyConstraint({ filters, query, region });

  return (
    <div className="subbar">
      <span className="subbl">Signal Lens</span>
      <div className="fscroll">
        {SIGNAL_FILTERS.map((f) => (
          <button
            key={f.key}
            className={`fpill ${filters[f.key] ? 'on' : ''}`}
            onClick={() => toggleFilter(f.key)}
          >
            <span className="fdotk" />
            {f.short}
          </button>
        ))}
      </div>
      {showClear && (
        <button className="fclear" onClick={clearFilters}>
          Clear
        </button>
      )}
    </div>
  );
}
