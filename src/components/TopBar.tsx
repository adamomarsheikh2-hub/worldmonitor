import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useClock } from '../hooks/useClock';
import { REGIONS } from '../lib/filters';
import { TensionBadge } from './TensionBadge';
import { useWorld } from '../state/WorldContext';
import { BookmarkIcon, SearchIcon } from './icons';
import { HealthStatus } from './HealthStatus';

export function TopBar() {
  const { query, setQuery, region, setRegion, theme, toggleTheme, openList, openIntel, saved, prio, openPanel } =
    useApp();
  const { news, alerts } = useData();
  const { index } = useWorld();

  // Enter in the search box opens the best-matching country.
  const openBestMatch = () => {
    const q = query.trim().toLowerCase();
    if (!q) return;
    const hit =
      index.find((c) => c.name.toLowerCase() === q || c.iso3.toLowerCase() === q) ??
      index.find((c) => c.name.toLowerCase().startsWith(q) || c.nameDe.toLowerCase().startsWith(q)) ??
      index.find((c) => c.name.toLowerCase().includes(q));
    if (hit) {
      openPanel(hit.iso3);
      setQuery('');
    }
  };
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
        <span className="wms">World Monitor · Country Intelligence</span>
      </div>

      <TensionBadge />

      <div className="topmid">
        <label className="search">
          <SearchIcon />
          <input
            type="text"
            placeholder="Find a country (Enter) or filter news…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') openBestMatch();
            }}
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
          {theme === 'navy' ? 'Dark' : 'Light'}
        </button>
      </div>

      <div className="topr">
        <button className="intelbtn" onClick={openIntel} title="Wealth-flow intelligence: flight-risk index, capital flows, targets">
          Wealth Flows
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
