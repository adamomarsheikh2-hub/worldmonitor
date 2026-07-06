import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import { useClock } from '../hooks/useClock';
import { COUNTRIES } from '../data/countries';
import { HIGH_IMPACT, REGIONS } from '../data/uaeData';
import { BookmarkIcon, SearchIcon } from './icons';

// Static counts (data is fixed; only the marks change at runtime).
const GLOBAL_NEWS_COUNT =
  HIGH_IMPACT.length +
  Object.values(COUNTRIES).reduce((s, c) => s + c.signals.length + c.intelligence.length, 0);
const HIGH_PRI_COUNT = HIGH_IMPACT.filter((n) => n.tags.includes('high')).length;

export function TopBar() {
  const { query, setQuery, region, setRegion, theme, toggleTheme, openList, saved, prio } = useApp();
  const clock = useClock();

  const markCount = useMemo(
    () =>
      Object.values(saved).filter(Boolean).length + Object.values(prio).filter(Boolean).length,
    [saved, prio],
  );

  return (
    <header className="topbar glass">
      <div className="wm">
        <span className="wmk">Asteria Sentinel</span>
        <span className="wms">Strategic News &amp; Country Intelligence</span>
      </div>

      <div className="topmid">
        <label className="search">
          <SearchIcon />
          <input
            type="text"
            placeholder="Search countries, deals, sectors…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="rsel">
          <select value={region} onChange={(e) => setRegion(e.target.value)}>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="live">
          <span className="livedot" />
          <span className="livet">Live</span>
        </div>
        <button className="themebtn" onClick={toggleTheme}>
          <span className="themesw" />
          {theme === 'navy' ? 'Navy' : 'Warm'}
        </button>
      </div>

      <div className="topr">
        <button className="listbtn" onClick={openList}>
          <BookmarkIcon />
          My List
          {markCount > 0 && <span className="listcount">{markCount}</span>}
        </button>
        <div className="tchips">
          <div className="tchip nav">
            <div className="tchipv">{GLOBAL_NEWS_COUNT}</div>
            <div className="tchipk">Global News</div>
          </div>
          <div className="tchip hi">
            <div className="tchipv">{HIGH_PRI_COUNT}</div>
            <div className="tchipk">High Priority</div>
          </div>
        </div>
        <div className="tdiv" />
        <div className="tmeta clockmeta">
          <div className="tmk">{clock}</div>
          <div className="tms">Updated 2 min ago</div>
        </div>
      </div>
    </header>
  );
}
