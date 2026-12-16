import { LS_RAIL_MIN } from '../lib/globeHandoff';
import { useEffect, useMemo, useState, useRef } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useWorld } from '../state/WorldContext';
import { actClass, displayAction, tierFromScore } from '../lib/scoring';
import { matchNews } from '../lib/filters';
import { Flag } from './Flag';
import { THREAT_COLORS, getHotspots, type Headline } from '../services/world';
import { useLang, type StringKey } from '../i18n';
import { useCountryName, useTerm } from '../lib/terms';
import { BriefCard } from './BriefCard';
import { CyberRail } from './CyberRail';
import { SourceLink } from './SourceLink';

const SIGNALS_SHOWN = 18;

export function RightRail({ drawerOpen = false }: { drawerOpen?: boolean } = {}) {
  const { query, region, filters, openNews, openPanel } = useApp();
  const { news } = useData();
  const { threat, byIso3, isoForName } = useWorld();
  const { t, ago, cname } = useLang();
  const term = useTerm();
  const country = useCountryName();
  const [signals, setSignals] = useState<(Headline & { iso3: string })[]>([]);
  // Minimized to its header on wide screens (remembered). The narrow-screen
  // drawer has its own open/close button and ignores this.
  const [min, setMin] = useState(() => {
    try {
      return localStorage.getItem(LS_RAIL_MIN) === '1';
    } catch {
      return false;
    }
  });
  const toggleMin = () =>
    setMin((m) => {
      try {
        localStorage.setItem(LS_RAIL_MIN, m ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !m;
    });
  // Signal Lens filters this list: bring it into view when a filter changes.
  const businessRef = useRef<HTMLDivElement>(null);
  const lensOn = Object.values(filters).some(Boolean);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (lensOn) businessRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [filters, lensOn, drawerOpen]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      getHotspots()
        .then((r) => alive && setSignals(r.items))
        .catch(() => {});
    load();
    const t = setInterval(load, 90000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const hotspots = useMemo(
    () =>
      Object.entries(threat)
        .map(([iso3, t]) => ({ iso3, ...t, name: byIso3[iso3]?.name ?? iso3, flag: byIso3[iso3]?.flag ?? '' }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 12),
    [threat, byIso3],
  );

  const stories = useMemo(
    () =>
      news.filter((n) =>
        matchNews(n, { query, region, filters }, (name) => {
          const iso = isoForName(name);
          return iso ? byIso3[iso]?.region : undefined;
        }),
      ),
    [news, query, region, filters, isoForName, byIso3],
  );

  // The top-bar search also filters Live signals (headline, source, country).
  const shownSignals = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return signals;
    return signals.filter((s) => {
      const c = byIso3[s.iso3];
      return `${s.title} ${s.source} ${c?.name ?? ''} ${c?.nameDe ?? ''} ${s.iso3}`.toLowerCase().includes(q);
    });
  }, [signals, query, byIso3]);

  return (
    <aside className={`rail newsrail glass ${min ? 'rail-min' : ''}`}>
      <button
        className="lyr-hd rail-hd"
        onClick={toggleMin}
        aria-expanded={!min}
        aria-controls="rail-body"
        title={min ? t('rail.expand') : t('rail.minimize')}
      >
        <span>{t('rail.show')}</span>
        <span className="lyr-caret">{min ? '▸' : '▾'}</span>
      </button>
      <div className="railscroll" id="rail-body">
        <div className="rsec">
          <div className="rhd">
            <div className="rhl">{t('rail.brief')}</div>
            <div className="rhc">{term('AI')}</div>
          </div>
          <BriefCard compact onCountry={openPanel} />
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">{t('rail.hotspots')}</div>
            <div className="rhc">{t('globe.threat')}</div>
          </div>
          {hotspots.length === 0 && <div className="opnote">{t('rail.sweeping')}</div>}
          {hotspots.map((h, i) => (
            <div key={h.iso3} className="hotrow" onClick={() => openPanel(h.iso3)}>
              <span className="rank">{i + 1}</span>
              <span className="hotflag">
                <Flag iso3={h.iso3} size={12} />
              </span>
              <span className="oppn">{cname(byIso3[h.iso3], h.name)}</span>
              <span className="hotlvl" style={{ color: THREAT_COLORS[h.level] }}>
                {t(`lvl.${h.level}` as StringKey)}
              </span>
              <span className="hotv" style={{ background: THREAT_COLORS[h.level] }}>
                {h.score}
              </span>
            </div>
          ))}
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">{t('rail.signals')}</div>
            <div className="rhc">{Math.min(SIGNALS_SHOWN, shownSignals.length)}</div>
          </div>
          {query.trim() && shownSignals.length === 0 && <div className="opnote">{t('rail.noStories')}</div>}
          {shownSignals.slice(0, SIGNALS_SHOWN).map((s) => (
            <div key={s.url || s.title} className="sigcard" onClick={() => openPanel(s.iso3)}>
              <div className="sigtop">
                <span className="sigcc">
                  <Flag iso3={s.iso3} size={10} /> {cname(byIso3[s.iso3], s.iso3)}
                </span>
                <span className="sigcat">{t(`cat.${s.categories[0]}` as StringKey)}</span>
                <span className="sigtime">{ago(s.publishedMs)}</span>
              </div>
              <div className="sighead">{s.title}</div>
              <div className="sigsrc">
                {s.source}
                {s.url && (
                  <SourceLink to={{ url: s.url, title: s.title, source: s.source, publishedMs: s.publishedMs }}>{t('rail.read')}</SourceLink>
                )}
              </div>
            </div>
          ))}
        </div>

        <CyberRail />

        <div className="rsec" ref={businessRef}>
          <div className="rhd">
            <div className="rhl">{t('rail.business')}</div>
            <div className="rhc">{stories.length}</div>
          </div>
          {stories.map((n) => (
            <div key={n.id} className={`hicard t-${tierFromScore(n.score)}`} onClick={() => openNews(n.id)}>
              <div className="hitop">
                <span className="hiscore">{n.score}</span>
                <span className="hicat">{term(n.category)}</span>
                <span className="hitime">{n.publishedMs ? ago(n.publishedMs) : n.time}</span>
              </div>
              <div className="hihead">{n.headline}</div>
              <div className="hicountry">{country(n.country)}</div>
              <div className="hiaction">
                <span className={`act ${actClass(displayAction(n))}`}>
                  <span className="actd" />
                  {term(displayAction(n))}
                </span>
                <span className="hiarrow">→</span>
              </div>
            </div>
          ))}
          {stories.length === 0 && (
            <div className="opnote" style={{ marginTop: 4 }}>
              {t('rail.noStories')}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
