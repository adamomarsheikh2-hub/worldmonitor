// Neutral country panel: basic facts and the current situation first, with
// tabs for government, news, threat picture, economy — and the deals &
// investment dossier where one exists.
import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../state/AppContext';
import { useWorld } from '../state/WorldContext';
import {
  CATEGORY_LABELS,
  THREAT_COLORS,
  getCountry,
  getCountryGov,
  type CountryProfile,
  type Leader,
  type ThreatCategory,
} from '../services/world';
import { Hemicycle } from './Hemicycle';
import { Flag } from './Flag';
import { CountryBriefView } from './CountryBrief';
import { CountryMarkets } from './CountryMarkets';
import { CountryCyber } from './CountryCyber';
import { ScoreBreakdown } from './ScoreBreakdown';
import { appLocale, useLang, type StringKey } from '../i18n';
import { getFeed, type FeedItem } from '../services/world';

type Tab = 'overview' | 'markets' | 'cyber' | 'briefing' | 'government' | 'news' | 'situation' | 'economy' | 'deals';

const profileCache = new Map<string, { at: number; p: CountryProfile }>();

// ---- formatting ------------------------------------------------------------
/** Fixed decimals in the app language ("2,5" in German). */
const dec = (v: number, d: number) => v.toLocaleString(appLocale(), { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtBig = (v?: number, prefix = '') => {
  if (v == null) return '—';
  if (v >= 1e12) return `${prefix}${dec(v / 1e12, 2)} T`;
  if (v >= 1e9) return `${prefix}${dec(v / 1e9, 1)} B`;
  if (v >= 1e6) return `${prefix}${dec(v / 1e6, 1)} M`;
  if (v >= 1e3) return `${prefix}${dec(v / 1e3, 0)} K`;
  return `${prefix}${Math.round(v)}`;
};
const fmtPct = (v?: number) => (v == null ? '—' : `${dec(v, 1)}%`);
const fmtArea = (v: number) => `${v >= 1e6 ? `${dec(v / 1e6, 2)} M` : v >= 1e3 ? `${Math.round(v / 1e3)} K` : v} km²`;

// WMO weather codes → label + glyph.
const WX_DE: Record<string, string> = {
  Clear: 'Klar',
  'Partly cloudy': 'Teils bewölkt',
  Overcast: 'Bedeckt',
  Fog: 'Nebel',
  Drizzle: 'Nieselregen',
  Rain: 'Regen',
  Snow: 'Schnee',
  Showers: 'Schauer',
  'Snow showers': 'Schneeschauer',
  Thunderstorm: 'Gewitter',
};
function wx(code: number): { label: string; icon: string } {
  if (code === 0) return { label: 'Clear', icon: '☀️' };
  if (code <= 2) return { label: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { label: 'Overcast', icon: '☁️' };
  if (code <= 48) return { label: 'Fog', icon: '🌫️' };
  if (code <= 57) return { label: 'Drizzle', icon: '🌦️' };
  if (code <= 67) return { label: 'Rain', icon: '🌧️' };
  if (code <= 77) return { label: 'Snow', icon: '🌨️' };
  if (code <= 82) return { label: 'Showers', icon: '🌦️' };
  if (code <= 86) return { label: 'Snow showers', icon: '🌨️' };
  return { label: 'Thunderstorm', icon: '⛈️' };
}
const compass = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

function useLocalTime(offsetSec: number | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  if (offsetSec == null) return null;
  const d = new Date(now + offsetSec * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const sign = offsetSec >= 0 ? '+' : '−';
  const oh = Math.floor(Math.abs(offsetSec) / 3600);
  const om = Math.round((Math.abs(offsetSec) % 3600) / 60);
  return `${hh}:${mm} GMT${sign}${oh}${om ? `:${String(om).padStart(2, '0')}` : ''}`;
}

// ---- component ---------------------------------------------------------------
export function CountryPanel() {
  const { panelIso3, closePanel, openPanel, hasDossier, openDossier, mode } = useApp();
  const { byIso3, threat: threatMap } = useWorld();
  const { t: tr, cname } = useLang();
  const [tab, setTab] = useState<Tab>('overview');
  const [p, setP] = useState<CountryProfile | null>(null);
  const [err, setErr] = useState(false);
  const [govPending, setGovPending] = useState(false);

  useEffect(() => {
    if (!panelIso3) return;
    const iso = panelIso3;
    setTab(mode === 'markets' ? 'markets' : 'overview');
    setErr(false);
    const hit = profileCache.get(iso);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000 && hit.p.government) {
      setP(hit.p);
      setGovPending(false);
      return;
    }
    setP(null);
    setGovPending(true);
    let alive = true;
    // Two requests: facts/news/threat arrive fast; government + weather follow.
    let base: CountryProfile | null = null;
    let gov: Awaited<ReturnType<typeof getCountryGov>> | null = null;
    const publish = () => {
      if (!alive || !base) return;
      const merged = gov ? { ...base, ...gov } : base;
      if (gov) profileCache.set(iso, { at: Date.now(), p: merged });
      setP(merged);
    };
    getCountry(iso)
      .then((b) => {
        base = b;
        publish();
      })
      .catch(() => alive && setErr(true));
    getCountryGov(iso)
      .then((g) => {
        gov = g;
        publish();
      })
      .catch(() => {})
      .finally(() => alive && setGovPending(false));
    return () => {
      alive = false;
    };
  }, [panelIso3]);

  // Switching World/Markets with a panel open jumps to the matching tab.
  useEffect(() => {
    setTab((cur) => (mode === 'markets' ? 'markets' : cur === 'markets' ? 'overview' : cur));
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePanel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closePanel]);

  const localTime = useLocalTime(p?.weather?.utcOffsetSec);

  if (!panelIso3) return null;
  const idx = byIso3[panelIso3];
  const enName = p?.meta.name ?? idx?.name ?? panelIso3;
  const name = cname(idx, enName);
  const t = p?.threat ?? (threatMap[panelIso3] ? { ...threatMap[panelIso3], split: null } : null);
  const tColor = t ? THREAT_COLORS[t.level] : 'var(--faint)';
  const dossierName = enName === 'United States' ? 'United States of America' : enName;
  const showDeals = hasDossier(dossierName);

  // Markets mode leads with markets; world mode with the overview.
  const tabs: [Tab, string][] =
    mode === 'markets'
      ? [
          ['markets', tr('tab.markets')],
          ['overview', tr('tab.overview')],
        ]
      : [
          ['overview', tr('tab.overview')],
          ['markets', tr('tab.markets')],
        ];
  tabs.push(
    ['briefing', tr('tab.briefing')],
    ['government', tr('tab.government')],
    ['news', tr('tab.news')],
    ['situation', tr('tab.situation')],
    ['economy', tr('tab.economy')],
    ['cyber', tr('tab.cyber')],
  );
  if (showDeals) tabs.push(['deals', tr('tab.deals')]);

  return (
    <aside className="cpanel glass" aria-label={tr('cp.panelAria', { name })}>
      <div className="cp-head">
        <div className="cp-kicker">
          {tr('cp.country').toUpperCase()} · {panelIso3}
          {t && (
            <>
              {' '}
              · <span style={{ color: tColor }}>{tr('cp.threat').toUpperCase()} {t.score}</span>
            </>
          )}
        </div>
        <button className="cp-close" onClick={closePanel} aria-label={tr('cp.close')}>
          ×
        </button>
        <div className="cp-title">
          <span className="cp-flag">
            <Flag iso3={panelIso3} size={22} />
          </span>
          <span className="cp-name">{name}</span>
        </div>
        <div className="cp-sub">
          {p ? `${p.meta.subregion || p.meta.region}` : idx ? idx.subregion || idx.region : ''}
          {localTime && (
            <>
              {' '}
              · {tr('cp.local')} {localTime}
            </>
          )}
        </div>

        {t && (
          <div className="cp-threat">
            <div className="cp-threat-row">
              <span className="cp-threat-k">{tr('cp.threatScore')}</span>
              <span className="cp-threat-v" style={{ color: tColor }}>
                {t.score}
              </span>
              <span className="cp-threat-l">
                <span className="cp-dot" style={{ background: tColor }} />
                {tr(`lvl.${t.level}` as StringKey)}
              </span>
            </div>
            <div className="cp-bar">
              <div className="cp-bar-fill" style={{ width: `${t.score}%`, background: tColor }} />
            </div>
          </div>
        )}

        {p?.government && (p.government.headOfState || p.government.headOfGovernment) && (
          <div className="cp-leaders">
            {p.government.headOfState && <LeaderChip l={p.government.headOfState} />}
            {p.government.headOfGovernment &&
              p.government.headOfGovernment.wikidata !== p.government.headOfState?.wikidata && (
                <LeaderChip l={p.government.headOfGovernment} />
              )}
          </div>
        )}

        <div className="cp-tabs" role="tablist">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              className={`cp-tab ${tab === k ? 'on' : ''}`}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="cp-body">
        {err && <div className="cp-empty">{tr('cp.loadFail')}</div>}
        {!p && !err && tab !== 'markets' && tab !== 'briefing' && tab !== 'cyber' && <Skeleton />}
        {p && tab === 'overview' && <Overview p={p} onBorder={openPanel} />}
        {tab === 'briefing' && <CountryBriefView iso3={panelIso3} />}
        {tab === 'markets' && <CountryMarkets iso3={panelIso3} />}
        {tab === 'cyber' && <CountryCyber iso3={panelIso3} />}
        {p && tab === 'government' && <Government p={p} pending={govPending} />}
        {p && tab === 'news' && <News p={p} iso3={panelIso3} />}
        {p && tab === 'situation' && <Situation p={p} />}
        {p && tab === 'economy' && <Economy p={p} />}
        {p && tab === 'deals' && (
          <div className="cp-sec">
            <div className="cp-sechd">{tr('tab.deals')}</div>
            <p className="cp-note">{tr('cp.dealsText', { name })}</p>
            <button className="cp-cta" onClick={() => openDossier(dossierName)}>
              {tr('cp.dealsOpen')}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

/** Office label, marked when the holder is acting / interim. */
function useOffice() {
  const { t: tr } = useLang();
  return (l: Leader) => (l.acting ? tr('cp.acting', { office: l.office }) : l.office);
}

function LeaderChip({ l }: { l: Leader }) {
  const office = useOffice();
  return (
    <a className="cp-leader" href={`https://www.wikidata.org/wiki/${l.wikidata}`} target="_blank" rel="noopener noreferrer">
      {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span className="cp-leader-ph">{l.name[0]}</span>}
      <span>
        <span className="cp-leader-n">{l.name}</span>
        <span className={`cp-leader-r${l.acting ? ' acting' : ''}`}>{office(l)}</span>
      </span>
    </a>
  );
}

function Skeleton() {
  return (
    <div className="cp-sec">
      {Array.from({ length: 7 }).map((_, i) => (
        <div className="cp-skel" key={i} style={{ width: `${60 + ((i * 37) % 35)}%` }} />
      ))}
    </div>
  );
}

function Row({ k, v, note }: { k: string; v: ReactNode; note?: string }) {
  return (
    <div className="cp-row">
      <span className="cp-k">{k}</span>
      <span className="cp-v">{v}</span>
      {note && <span className="cp-n">{note}</span>}
    </div>
  );
}

function Overview({ p, onBorder }: { p: CountryProfile; onBorder: (iso3: string) => void }) {
  const { t: tr, lang, cname } = useLang();
  const { byIso3 } = useWorld();
  const wxl = (code: number) => (lang === 'de' ? WX_DE[wx(code).label] ?? wx(code).label : wx(code).label);
  const ofGdp = tr('cp.ofGdp');
  const ind = p.indicators ?? {};
  const w = p.weather;
  return (
    <>
      <div className="cp-sec">
        <div className="cp-region">
          {p.meta.region}
          {p.meta.subregion ? ` / ${p.meta.subregion}` : ''}
        </div>
        <Row k={tr('cp.capital')} v={p.government?.capital?.name ?? (p.meta.capital || '—')} />
        <Row k={tr('cp.population')} v={fmtBig(ind.population?.value)} note={ind.population?.year} />
        <Row k={tr('cp.area')} v={fmtArea(p.meta.area)} />
        <Row k={tr('cp.gdp')} v={fmtBig(ind.gdp?.value, '$')} note={ind.gdp?.year} />
        <Row k={tr('cp.debt')} v={ind.debt ? `${dec(ind.debt.value, 0)}% ${ofGdp}` : '—'} note={ind.debt?.year} />
        <Row k={tr('cp.currency')} v={p.meta.currencies.map((c) => `${c.code}`).join(', ') || '—'} />
        <Row
          k={tr('cp.usdRate')}
          v={p.fx ? (p.fx.code === 'USD' ? '—' : `1 ${p.fx.code} = $${p.fx.usd < 0.01 ? p.fx.usd.toLocaleString(appLocale(), { maximumSignificantDigits: 2 }) : dec(p.fx.usd, 3)}`) : '—'}
          note={p.fx && p.fx.code !== 'USD' ? 'LIVE' : undefined}
        />
        <Row k={tr('cp.languages')} v={p.meta.languages.join(', ') || '—'} />
        <Row k={tr('cp.system')} v={p.government?.system[0] ?? '—'} />
      </div>

      {w && (
        <div className="cp-sec">
          <div className="cp-sechd">
            {tr('cp.weather')} · {p.weatherAt}
          </div>
          <div className="cp-wx">
            <span className="cp-wx-i">{wx(w.code).icon}</span>
            <span className="cp-wx-t">{dec(w.tempC, 1)}°C</span>
            <span className="cp-wx-l">{wxl(w.code)}</span>
          </div>
          <div className="cp-wxgrid">
            <Row k={tr('cp.wind')} v={`${Math.round(w.windKmh)} km/h ${compass(w.windDir)}`} />
            <Row k={tr('cp.humidity')} v={`${w.humidity}%`} />
            <Row k={tr('cp.precip')} v={`${w.precipMm} mm`} />
            <Row k={tr('cp.clouds')} v={`${w.cloud}%`} />
          </div>
          <div className="cp-wxdays">
            {w.daily.map((d) => (
              <div className="cp-wxday" key={d.date}>
                <span className="cp-wxday-d">
                  {new Date(`${d.date}T12:00:00Z`).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', {
                    weekday: 'short',
                    timeZone: 'UTC',
                  })}
                </span>
                <span className="cp-wxday-i">{wx(d.code).icon}</span>
                <span className="cp-wxday-t">
                  {Math.round(d.max)}° <span className="cp-faint">{Math.round(d.min)}°</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {p.meta.borders.length > 0 && (
        <div className="cp-sec">
          <div className="cp-sechd">{tr('cp.neighbours')}</div>
          <div className="cp-chips">
            {p.meta.borders.map((b) => (
              <button className="cp-chip" key={b} onClick={() => onBorder(b)}>
                <Flag iso3={b} size={11} /> {cname(byIso3[b], b)}
              </button>
            ))}
          </div>
        </div>
      )}

      {p.headlines.length > 0 && (
        <div className="cp-sec">
          <div className="cp-sechd">{tr('cp.latest')}</div>
          <HeadlineList items={p.headlines.slice(0, 5)} />
        </div>
      )}
    </>
  );
}

function Government({ p, pending }: { p: CountryProfile; pending: boolean }) {
  const { t: tr } = useLang();
  const g = p.government;
  if (!g && pending) return <Skeleton />;
  if (!g) return <div className="cp-empty">{tr('cp.noGov')}</div>;
  return (
    <>
      <div className="cp-sec">
        <div className="cp-sechd">{tr('tab.government')}</div>
        <Row k={tr('cp.system')} v={g.system.join(' · ') || '—'} />
        {g.headOfState && <LeaderCard l={g.headOfState} role={tr('cp.headOfState')} />}
        {g.headOfGovernment && g.headOfGovernment.wikidata !== g.headOfState?.wikidata && (
          <LeaderCard l={g.headOfGovernment} role={tr('cp.headOfGov')} />
        )}
      </div>
      {g.legislature && (
        <div className="cp-sec">
          <div className="cp-sechd">
            {tr('cp.legislature')} · {g.legislature.name}
          </div>
          {g.legislature.chambers.length === 0 && <div className="cp-note">{tr('cp.noChambers')}</div>}
          {g.legislature.chambers.map((c) => (
            <div className="cp-chamber" key={c.wikidata}>
              <div className="cp-chamber-hd">
                <span>{c.name}</span>
                <span className="cp-faint">{c.seats ? `${c.seats} ${tr('cp.seats')}` : ''}</span>
              </div>
              {c.seats ? <Hemicycle seats={c.seats} parties={c.parties} /> : null}
              {c.seats && c.parties.length === 0 && (
                <div className="cp-note">{tr(c.nonpartisan ? 'cp.nonpartisan' : 'cp.noParties')}</div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="cp-src">{tr('cp.srcWikidata')}</div>
    </>
  );
}

function LeaderCard({ l, role }: { l: Leader; role: string }) {
  const office = useOffice();
  return (
    <a className="cp-lcard" href={`https://www.wikidata.org/wiki/${l.wikidata}`} target="_blank" rel="noopener noreferrer">
      {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span className="cp-leader-ph">{l.name[0]}</span>}
      <span>
        <span className="cp-lcard-r">{role.toUpperCase()}</span>
        <span className="cp-lcard-n">{l.name}</span>
        <span className={`cp-lcard-o${l.acting ? ' acting' : ''}`}>{office(l)}</span>
      </span>
      <span className="cp-ext">↗</span>
    </a>
  );
}

function HeadlineList({ items }: { items: CountryProfile['headlines'] }) {
  const { t: tr, ago } = useLang();
  return (
    <div className="cp-news">
      {items.map((h) => (
        <a className="cp-nitem" key={h.url || h.title} href={h.url} target="_blank" rel="noreferrer">
          <span className="cp-nmeta">
            {h.source} · {ago(h.publishedMs)}
            {h.categories.map((c) => (
              <span className={`cp-ncat c-${c}`} key={c}>
                {tr(`cat.${c}` as StringKey)}
              </span>
            ))}
          </span>
          <span className="cp-ntitle">{h.title}</span>
        </a>
      ))}
    </div>
  );
}

function News({ p, iso3 }: { p: CountryProfile; iso3: string }) {
  const { t: tr, ago } = useLang();
  const [tg, setTg] = useState<FeedItem[]>([]);
  useEffect(() => {
    let alive = true;
    getFeed({ iso3, kind: 'telegram', limit: 15 })
      .then((l) => alive && setTg(l))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [iso3]);
  const telegram = tg.length > 0 && (
    <div className="cp-sec">
      <div className="cp-sechd">{tr('cp.telegram')}</div>
      <HeadlineList items={tg} />
    </div>
  );
  if (p.headlines.length === 0) return telegram || <div className="cp-empty">{tr('cp.noNews')}</div>;
  return (
    <>
      <div className="cp-sec">
        <div className="cp-sechd">
          {tr('cp.last3', { n: p.headlines.length })}
          {p.pulseAt && (
            <span className="cp-faint">
              {' '}
              · {tr('cp.updated')} {ago(p.pulseAt)}
            </span>
          )}
        </div>
        <HeadlineList items={p.headlines} />
      </div>
      {telegram}
    </>
  );
}

function Situation({ p }: { p: CountryProfile }) {
  const { t: tr } = useLang();
  const t = p.threat;
  if (!t) return <div className="cp-empty">{tr('cp.noThreat')}</div>;
  const flagged = p.headlines.filter((h) => h.categories.length > 0);
  const cats = Object.keys(CATEGORY_LABELS) as ThreatCategory[];
  return (
    <>
      <div className="cp-sec">
        <div className="cp-sechd">{t.breakdown ? tr('sc.title') : tr('cp.picture')}</div>
        {t.breakdown ? (
          <ScoreBreakdown t={{ ...t, breakdown: t.breakdown }} />
        ) : (
          <>
            <p className="cp-note">{tr('sc.provisional')}</p>
            <p className="cp-note">{tr('cp.share', { f: t.flagged, t: t.total })}</p>
            {cats.map((c) => (
              <div className="cp-split" key={c}>
                <span className="cp-split-k">{tr(`cat.${c}` as StringKey)}</span>
                <span className="cp-split-bar">
                  <span className={`cp-split-fill c-${c}`} style={{ width: `${Math.min(100, t.split[c])}%` }} />
                </span>
                <span className="cp-split-v">{t.split[c]}%</span>
              </div>
            ))}
          </>
        )}
      </div>
      <div className="cp-sec">
        <div className="cp-sechd">{tr('cp.driving')}</div>
        {flagged.length ? (
          <HeadlineList items={flagged} />
        ) : (
          <div className="cp-note">{tr('cp.noFlagged')}</div>
        )}
      </div>
    </>
  );
}

function Economy({ p }: { p: CountryProfile }) {
  const { t: tr, num } = useLang();
  const i = p.indicators ?? {};
  const ofGdp = tr('cp.ofGdp');
  return (
    <div className="cp-sec">
      <div className="cp-sechd">{tr('cp.economy')}</div>
      <Row k={tr('cp.gdp')} v={fmtBig(i.gdp?.value, '$')} note={i.gdp?.year} />
      <Row k={tr('cp.gdpPc')} v={i.gdpPerCapita ? `$${num(Math.round(i.gdpPerCapita.value), 0)}` : '—'} note={i.gdpPerCapita?.year} />
      <Row k={tr('cp.growth')} v={fmtPct(i.gdpGrowth?.value)} note={i.gdpGrowth?.year} />
      <Row k={tr('cp.inflation')} v={fmtPct(i.inflation?.value)} note={i.inflation?.year} />
      <Row k={tr('cp.unemployment')} v={fmtPct(i.unemployment?.value)} note={i.unemployment?.year} />
      <Row k={tr('cp.debt')} v={i.debt ? `${dec(i.debt.value, 0)}% ${ofGdp}` : '—'} note={i.debt?.year} />
      <Row k={tr('cp.military')} v={i.military ? `${dec(i.military.value, 1)}% ${ofGdp}` : '—'} note={i.military?.year} />
      <Row
        k={tr('cp.fx')}
        v={p.fx && p.fx.code !== 'USD' ? `1 USD = ${num(p.fx.perUsd, 3)} ${p.fx.code}` : '—'}
        note={p.fx && p.fx.code !== 'USD' ? 'LIVE' : undefined}
      />
      <div className="cp-src">{tr('cp.srcEconomy')}</div>
    </div>
  );
}
