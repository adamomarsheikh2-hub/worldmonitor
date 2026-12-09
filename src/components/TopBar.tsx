import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useClock } from '../hooks/useClock';
import { ALL_REGIONS, REGIONS } from '../lib/filters';
import { TensionBadge } from './TensionBadge';
import { useWorld } from '../state/WorldContext';
import { useLang, type StringKey } from '../i18n';
import { BookmarkIcon, SearchIcon } from './icons';
import { HealthStatus } from './HealthStatus';

export function TopBar() {
  const { query, setQuery, region, setRegion, theme, toggleTheme, openList, openIntel, saved, prio, openPanel, mode, setMode } =
    useApp();
  const { alerts } = useData();
  const { index } = useWorld();
  const { t, lang, setLang } = useLang();
  const clock = useClock();
  const navigate = useNavigate();

  // Enter in the search box opens the best-matching country (English or German name).
  const openBestMatch = () => {
    const q = query.trim().toLowerCase();
    if (!q) return;
    const hit =
      index.find((c) => c.name.toLowerCase() === q || c.nameDe.toLowerCase() === q || c.iso3.toLowerCase() === q) ??
      index.find((c) => c.name.toLowerCase().startsWith(q) || c.nameDe.toLowerCase().startsWith(q)) ??
      index.find((c) => c.name.toLowerCase().includes(q) || c.nameDe.toLowerCase().includes(q));
    if (hit) {
      openPanel(hit.iso3);
      setQuery('');
    }
  };

  const markCount = useMemo(
    () => Object.values(saved).filter(Boolean).length + Object.values(prio).filter(Boolean).length,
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
        <span className="wms">{t('top.tagline')}</span>
      </div>

      <TensionBadge />

      <div className="modesw" role="tablist" aria-label="Mode">
        {(['world', 'markets'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {t(`mode.${m}`)}
          </button>
        ))}
      </div>

      <div className="topmid">
        <label className="search">
          <SearchIcon />
          <input
            type="text"
            placeholder={t('top.search')}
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
                {r === ALL_REGIONS ? t('top.allRegions') : t(`region.${r}` as StringKey)}
              </option>
            ))}
          </select>
        </div>
        <HealthStatus />
        <button className="themebtn" onClick={toggleTheme}>
          <span className="themesw" />
          {theme === 'navy' ? t('top.dark') : t('top.light')}
        </button>
        <div className="langsw" role="group" aria-label="Language">
          {(['en', 'de'] as const).map((l) => (
            <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="topr">
        <a className="termbtn" href="/terminal" target="_blank" rel="noreferrer" title={t('term.title')}>
          <span className="term-live-dot" />
          {t('top.terminal')} ↗
        </a>
        <button className="intelbtn" onClick={openIntel} title="Wealth-flow intelligence: flight-risk index, capital flows, targets">
          {t('top.wealth')}
          {alerts.length > 0 && <span className="intelcount">{alerts.length}</span>}
        </button>
        <button className="listbtn" onClick={openList}>
          <BookmarkIcon />
          {t('top.list')}
          {markCount > 0 && <span className="listcount">{markCount}</span>}
        </button>
        <div className="tdiv" />
        <div className="tmeta clockmeta">
          <div className="tmk">{clock}</div>
        </div>
      </div>
    </header>
  );
}
