import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useClock } from '../hooks/useClock';
import { useBarFit } from '../hooks/useBarFit';
import { ALL_REGIONS, REGIONS } from '../lib/filters';
import { TensionBadge } from './TensionBadge';
import { useWorld } from '../state/WorldContext';
import { useLang, type StringKey } from '../i18n';
import { BookmarkIcon, SearchIcon } from './icons';
import { HealthStatus } from './HealthStatus';
import { ChangesButton } from './ChangesDigest';

export function TopBar() {
  const { query, setQuery, region, setRegion, theme, toggleTheme, openList, openIntel, saved, prio, openPanel, mode, setMode } =
    useApp();
  const { alerts } = useData();
  const { index } = useWorld();
  const { t, lang, setLang } = useLang();
  const clock = useClock();
  const navigate = useNavigate();
  // Phones: the search box hides behind a button and opens over the second row.
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const barRef = useRef<HTMLElement>(null);
  const midRef = useRef<HTMLDivElement>(null);
  useBarFit(barRef, midRef, [lang, theme, searchOpen]);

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
      setSearchOpen(false);
    }
  };

  const markCount = useMemo(
    () => Object.values(saved).filter(Boolean).length + Object.values(prio).filter(Boolean).length,
    [saved, prio],
  );

  return (
    <header ref={barRef} className={`topbar glass${searchOpen ? ' search-open' : ''}`}>
      <div
        className="wm"
        onClick={() => navigate('/')}
        role="button"
        tabIndex={0}
        title={t('top.intro')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') navigate('/');
        }}
      >
        <span className="wmk">Asteria Sentinel</span>
        <span className="wms">{t('top.tagline')}</span>
      </div>

      <TensionBadge />

      <div className="modesw" role="tablist" aria-label={t('top.mode')}>
        {(['world', 'markets'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {t(`mode.${m}`)}
          </button>
        ))}
      </div>

      <div className="topmid" ref={midRef}>
        <button
          type="button"
          className="searchbtn"
          aria-label={t('top.searchShort')}
          aria-expanded={searchOpen}
          onClick={() => {
            setSearchOpen(true);
            setTimeout(() => searchRef.current?.focus(), 0);
          }}
        >
          <SearchIcon />
        </button>
        <label className="search">
          <SearchIcon />
          <input
            ref={searchRef}
            type="text"
            placeholder={t('top.searchPh')}
            aria-label={t('top.searchPh')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') openBestMatch();
              if (e.key === 'Escape') setSearchOpen(false);
            }}
            onBlur={() => {
              if (!query.trim()) setSearchOpen(false);
            }}
          />
          {searchOpen && (
            <button
              type="button"
              className="searchclose"
              aria-label={t('cp.close')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery('');
                setSearchOpen(false);
              }}
            >
              ×
            </button>
          )}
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
        <button
          className="themebtn"
          onClick={toggleTheme}
          title={theme === 'navy' ? t('top.dark') : t('top.light')}
          aria-label={theme === 'navy' ? t('top.dark') : t('top.light')}
        >
          <span className="themesw" />
          <span className="themetxt">{theme === 'navy' ? t('top.dark') : t('top.light')}</span>
        </button>
        <div className="langsw" role="group" aria-label={t('top.lang')}>
          {(['en', 'de'] as const).map((l) => (
            <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="topr">
        <a className="termbtn" href="/terminal" target="_blank" rel="noreferrer" title={t('term.title')} aria-label={t('term.title')}>
          <span className="term-live-dot" />
          <span className="termtxt">{t('top.terminal')} </span>↗
        </a>
        <ChangesButton />
        <button className="intelbtn" onClick={openIntel} title={t('top.intel')}
          aria-label={`${t('top.intel')}${alerts.length ? ` (${alerts.length})` : ''}`}
        >
          <span className="inteltxt">{t('top.intel')}</span>
          <span className="intelic" aria-hidden>
            ◎
          </span>
          {alerts.length > 0 && <span className="intelcount">{alerts.length}</span>}
        </button>
        <button className="listbtn" onClick={openList} aria-label={t('top.list')}>
          <BookmarkIcon />
          <span className="listtxt">{t('top.list')}</span>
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
