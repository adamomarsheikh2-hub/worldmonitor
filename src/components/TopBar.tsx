import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useClock } from '../hooks/useClock';
import { REGIONS } from '../data/uaeData';
import { BookmarkIcon, SearchIcon } from './icons';
import { HealthStatus } from './HealthStatus';

export function TopBar() {
  const { query, setQuery, region, setRegion, theme, toggleTheme, openList, openIntel, saved, prio } =
    useApp();
  const { news, alerts } = useData();
  const clock = useClock();
  const navigate = useNavigate();

  const alertCount = alerts.length;

  const globalNewsCount = news.length;
  const highPriCount = useMemo(
    () => news.filter((n) => n.tags.includes('high')).length,
    [news],
  );

  const markCount = useMemo(
    () =>
      Object.values(saved).filter(Boolean).length + Object.values(prio).filter(Boolean).length,
    [saved, prio],
  );

  return (
    <header className="topbar glass">
      <div
        className="wm"
        onClick={() => navigate('/')}
        role="button"
        tabIndex={0}
        title="Back to intro"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') navigate('/');
        }}
      >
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
        <HealthStatus />
        <button className="themebtn" onClick={toggleTheme}>
          <span className="themesw" />
          {theme === 'navy' ? 'Navy' : 'Warm'}
        </button>
      </div>

      <div className="topr">
        <button className="intelbtn" onClick={openIntel} title="Abu Dhabi Global Intelligence Platform">
          <span className="intelbtn-dot" />
          Intelligence
          {alertCount > 0 && <span className="intelcount">{alertCount}</span>}
        </button>
        <button className="listbtn" onClick={openList}>
          <BookmarkIcon />
          My List
          {markCount > 0 && <span className="listcount">{markCount}</span>}
        </button>
        <div className="tchips">
          <div className="tchip nav">
            <div className="tchipv">{globalNewsCount}</div>
            <div className="tchipk">Global News</div>
          </div>
          <div className="tchip hi">
            <div className="tchipv">{highPriCount}</div>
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
