// Neutral country panel: basic facts and the current situation first, with
// tabs for government, news, threat picture, economy — and the deals &
// investment dossier where one exists.
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
import { SourceLink } from './SourceLink';
import { Retry } from './Retry';
import { useTerm } from '../lib/terms';

type Tab = 'overview' | 'markets' | 'cyber' | 'briefing' | 'government' | 'news' | 'situation' | 'economy' | 'deals';

const profileCache = new Map<string, { at: number; p: CountryProfile }>();

// ---- formatting ------------------------------------------------------------
/** Fixed decimals in the app language ("2,5" in German). */
const dec = (v: number, d: number) => v.toLocaleString(appLocale(), { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtBig = (v: number, prefix = '') => {
  const de = appLocale() === 'de-DE';
  // "$5.05 T" / "5,05 Bio. $"
  const out = (n: string, en: string, deUnit: string) =>
    de ? [n, deUnit, prefix].filter(Boolean).join(' ') : `${prefix}${n}${en ? ` ${en}` : ''}`;
  if (v >= 1e12) return out(dec(v / 1e12, 2), 'T', 'Bio.');
  if (v >= 1e9) return out(dec(v / 1e9, 1), 'B', 'Mrd.');
  if (v >= 1e6) return out(dec(v / 1e6, 1), 'M', 'Mio.');
  if (v >= 1e3 && !de) return out(dec(v / 1e3, 0), 'K', '');
  return out(dec(v, 0), '', '');
};
/** "2.5%" / "2,5 %" (narrow no-break space). */
const pct = (v: number, d: number) => `${dec(v, d)}${appLocale() === 'de-DE' ? '\u202f%' : '%'}`;
const usd = (v: number) => {
  const n = v < 0.01 ? v.toLocaleString(appLocale(), { maximumSignificantDigits: 2 }) : dec(v, 3);
  return appLocale() === 'de-DE' ? `${n} $` : `$${n}`;
};
const fmtArea = (v: number) => `${v < 1000 ? v.toLocaleString(appLocale()) : fmtBig(v)} km²`;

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
const compass = (deg: number, dirs: string) => dirs.split(' ')[Math.round(deg / 45) % 8];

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
  const [attempt, setAttempt] = useState(0);
  const lastAttempt = useRef(0);
  const term = useTerm();

  useEffect(() => {
    if (!panelIso3) return;
    const iso = panelIso3;
    if (lastAttempt.current === attempt) setTab(mode === 'markets' ? 'markets' : 'overview'); // "Try again" keeps the tab
    lastAttempt.current = attempt;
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
    let again: ReturnType<typeof setTimeout> | undefined;
    let gov: Awaited<ReturnType<typeof getCountryGov>> | null = null;
    const publish = () => {
      if (!alive || !base) return;
      const merged = gov ? { ...base, ...gov } : base;
      if (gov && base.pulseAt && !base.indicators?.failed && !base.fxFailed) profileCache.set(iso, { at: Date.now(), p: merged });
      setP(merged);
    };
    getCountry(iso)
      .then((b) => {
        base = b;
        publish();
        // No news reading yet: the server is fetching one, so ask once more.
        if (!b.pulseAt) {
          again = setTimeout(() => {
            getCountry(iso)
              .then((b2) => {
                base = b2;
                publish();
              })
              .catch(() => {});
          }, 15000);
        }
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
      clearTimeout(again);
    };
  }, [panelIso3, attempt]);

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
          {p ? term(p.meta.subregion || p.meta.region) : idx ? term(idx.subregion || idx.region) : ''}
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
        {err && !p && tab !== 'markets' && tab !== 'briefing' && tab !== 'cyber' && (
          <Retry text={tr('cp.loadFail')} onRetry={() => setAttempt((n) => n + 1)} />
        )}
        {p &&
          !govPending &&
          (tab === 'overview' || tab === 'economy') &&
          (!p.indicators || !!p.indicators.failed || p.fxFailed || !p.government) && (
            <Retry text={tr('cp.partFail')} onRetry={() => setAttempt((n) => n + 1)} />
          )}
        {!p && !err && tab !== 'markets' && tab !== 'briefing' && tab !== 'cyber' && <Skeleton />}
        {p && tab === 'overview' && <Overview p={p} pending={govPending} onBorder={openPanel} />}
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

/** Wikidata's label in the UI language; the English one where it has no German. */
const pick = (lang: string, en: string, de?: string) => (lang === 'de' && de ? de : en);

/** What a missing figure shows: the source has no value, or it didn't answer. */
function useGap() {
  const { t: tr } = useLang();
  return (src: string, failed: boolean) => <span className="cp-gap">{tr(failed ? 'cp.notNow' : 'cp.noData', { src })}</span>;
}
type IndicatorKey = Exclude<keyof NonNullable<CountryProfile['indicators']>, 'failed'>;
/** Value and year for a World Bank figure, or why there is none. */
function useIndicator(p: CountryProfile) {
  const { t: tr } = useLang();
  const gap = useGap();
  return (k: IndicatorKey, show: (v: number) => string): { v: ReactNode; note?: string } => {
    const i = p.indicators?.[k];
    if (i) return { v: show(i.value), note: i.src ? `${i.year} · ${i.src}` : i.year };
    const failed = !p.indicators || !!p.indicators.failed?.includes(k);
    return { v: gap(tr(failed ? 'cp.wb' : 'cp.wbOf'), failed) };
  };
}

/** Office label, marked when the holder is acting / interim. */
function useOffice() {
  const { t: tr, lang } = useLang();
  return (l: Leader) => {
    // Without an office item the server sends the bare role.
    const office =
      l.office === 'Head of state'
        ? tr('cp.headOfState')
        : l.office === 'Head of government'
          ? tr('cp.headOfGov')
          : lang === 'de' && !l.officeDe && l.role
            ? // No German title on Wikidata: the generic role, not an English title.
              tr(l.role === 'hos' ? 'cp.headOfState' : 'cp.headOfGov')
            : pick(lang, l.office, l.officeDe);
    // Wikidata writes some English offices in lower case ("president of Germany").
    const shown = office.charAt(0).toUpperCase() + office.slice(1);
    return l.acting ? tr('cp.acting', { office: shown }) : shown;
  };
}

function LeaderChip({ l }: { l: Leader }) {
  const office = useOffice();
  return (
    <SourceLink className="cp-leader" to={{ url: `https://www.wikidata.org/wiki/${l.wikidata}`, title: l.name, source: 'Wikidata', kind: 'page' }}>
      {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span className="cp-leader-ph">{l.name[0]}</span>}
      <span>
        <span className="cp-leader-n">{l.name}</span>
        <span className={`cp-leader-r${l.acting ? ' acting' : ''}`}>{office(l)}</span>
      </span>
    </SourceLink>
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

function Overview({ p, pending, onBorder }: { p: CountryProfile; pending: boolean; onBorder: (iso3: string) => void }) {
  const { t: tr, lang, cname } = useLang();
  const term = useTerm();
  const gap = useGap();
  const ind = useIndicator(p);
  const g = p.government;
  const cap = g?.capital;
  const { byIso3 } = useWorld();
  const wxl = (code: number) => (lang === 'de' ? WX_DE[wx(code).label] ?? wx(code).label : wx(code).label);
  const ofGdp = tr('cp.ofGdp');
  const w = p.weather;
  return (
    <>
      <div className="cp-sec">
        <div className="cp-region">
          {term(p.meta.region)}
          {p.meta.subregion ? ` / ${term(p.meta.subregion)}` : ''}
        </div>
        <Row k={tr('cp.capital')} v={cap ? pick(lang, cap.name, cap.nameDe) : p.meta.capital || gap('Wikidata', !pending && !g)} />
        <Row k={tr('cp.population')} {...ind('population', (v) => fmtBig(v))} />
        <Row k={tr('cp.area')} v={fmtArea(p.meta.area)} />
        <Row k={tr('cp.gdp')} {...ind('gdp', (v) => fmtBig(v, '$'))} />
        <Row k={tr('cp.debt')} {...ind('debt', (v) => `${pct(v, 0)} ${ofGdp}`)} />
        <Row k={tr('cp.currency')} v={p.meta.currencies.map((c) => `${c.code}`).join(', ') || '—'} />
        <Row
          k={tr('cp.usdRate')}
          v={
            p.meta.currencies[0]?.code === 'USD'
              ? tr('cp.usesUsd')
              : p.fx
                ? `1 ${p.fx.code} = ${usd(p.fx.usd)}`
                : gap('open.er-api.com', !!p.fxFailed)
          }
          note={p.fx && p.fx.code !== 'USD' ? tr('cp.live') : undefined}
        />
        <Row k={tr('cp.languages')} v={((lang === 'de' && p.meta.languagesDe) || p.meta.languages).join(', ') || '—'} />
        <Row k={tr('cp.system')} v={g?.system[0] ? pick(lang, g.system[0], g.systemDe?.[0]) : pending ? '…' : gap('Wikidata', !g)} />
      </div>

      {w && (
        <div className="cp-sec">
          <div className="cp-sechd">
            {tr('cp.weather')} · {pick(lang, p.weatherAt, p.weatherAtDe)}
          </div>
          <div className="cp-wx">
            <span className="cp-wx-i">{wx(w.code).icon}</span>
            <span className="cp-wx-t">{dec(w.tempC, 1)}°C</span>
            <span className="cp-wx-l">{wxl(w.code)}</span>
          </div>
          <div className="cp-wxgrid">
            <Row k={tr('cp.wind')} v={`${Math.round(w.windKmh)} km/h ${compass(w.windDir, tr('cp.dirs'))}`} />
            <Row k={tr('cp.humidity')} v={pct(w.humidity, 0)} />
            <Row k={tr('cp.precip')} v={`${w.precipMm.toLocaleString(appLocale())} mm`} />
            <Row k={tr('cp.clouds')} v={pct(w.cloud, 0)} />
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

      {!w && !pending && <div className="cp-note">{tr('cp.noWeather')}</div>}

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
  const { t: tr, lang } = useLang();
  const gap = useGap();
  const g = p.government;
  if (!g && pending) return <Skeleton />;
  if (!g) return <div className="cp-empty">{tr('cp.noGov')}</div>;
  return (
    <>
      <div className="cp-sec">
        <div className="cp-sechd">{tr('tab.government')}</div>
        <Row k={tr('cp.system')} v={g.system.map((s, i) => pick(lang, s, g.systemDe?.[i])).join(' · ') || gap('Wikidata', false)} />
        {g.headOfState && <LeaderCard l={g.headOfState} role={tr('cp.headOfState')} />}
        {g.headOfGovernment && g.headOfGovernment.wikidata !== g.headOfState?.wikidata && (
          <LeaderCard l={g.headOfGovernment} role={tr('cp.headOfGov')} />
        )}
      </div>
      {g.legislature && (
        <div className="cp-sec">
          <div className="cp-sechd">
            {tr('cp.legislature')} · {g.legislature.name === 'Parliament' ? tr('cp.parliament') : pick(lang, g.legislature.name, g.legislature.nameDe)}
          </div>
          {g.legislature.chambers.length === 0 && <div className="cp-note">{tr('cp.noChambers')}</div>}
          {g.legislature.chambers.map((c) => (
            <div className="cp-chamber" key={c.wikidata}>
              <div className="cp-chamber-hd">
                <span>{pick(lang, c.name, c.nameDe)}</span>
                <span className="cp-faint">{c.seats ? `${c.seats} ${tr('cp.seats')}` : ''}</span>
              </div>
              {c.seats ? <Hemicycle seats={c.seats} parties={c.parties.map((x) => ({ ...x, name: pick(lang, x.name, x.nameDe) }))} /> : null}
              {c.seats && c.parties.length === 0 && (
                <div className="cp-note">{tr(c.nonpartisan ? 'cp.nonpartisan' : 'cp.noParties')}</div>
              )}
            </div>
          ))}
        </div>
      )}
      {!g.legislature && (
        <div className="cp-note">
          {tr('cp.legislature')}: {gap('Wikidata', false)}
        </div>
      )}
      <div className="cp-src">{tr('cp.srcWikidata')}</div>
    </>
  );
}

function LeaderCard({ l, role }: { l: Leader; role: string }) {
  const office = useOffice();
  return (
    <SourceLink className="cp-lcard" to={{ url: `https://www.wikidata.org/wiki/${l.wikidata}`, title: l.name, source: 'Wikidata', kind: 'page' }}>
      {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span className="cp-leader-ph">{l.name[0]}</span>}
      <span>
        <span className="cp-lcard-r">{role.toUpperCase()}</span>
        <span className="cp-lcard-n">{l.name}</span>
        <span className={`cp-lcard-o${l.acting ? ' acting' : ''}`}>{office(l)}</span>
      </span>
    </SourceLink>
  );
}

function HeadlineList({ items }: { items: CountryProfile['headlines'] }) {
  const { t: tr, ago } = useLang();
  return (
    <div className="cp-news">
      {items.map((h) => (
        <SourceLink className="cp-nitem" key={h.url || h.title} to={{ url: h.url, title: h.title, source: h.source, publishedMs: h.publishedMs }}>
          <span className="cp-nmeta">
            {h.source} · {ago(h.publishedMs)}
            {h.categories.map((c) => (
              <span className={`cp-ncat c-${c}`} key={c}>
                {tr(`cat.${c}` as StringKey)}
              </span>
            ))}
          </span>
          <span className="cp-ntitle">{h.title}</span>
        </SourceLink>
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
                <span className="cp-split-v">{pct(t.split[c], 0)}</span>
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
  const ind = useIndicator(p);
  const gap = useGap();
  const ofGdp = tr('cp.ofGdp');
  return (
    <div className="cp-sec">
      <div className="cp-sechd">{tr('cp.economy')}</div>
      <Row k={tr('cp.gdp')} {...ind('gdp', (v) => fmtBig(v, '$'))} />
      <Row k={tr('cp.gdpPc')} {...ind('gdpPerCapita', (v) => (appLocale() === 'de-DE' ? `${num(v, 0)} $` : `$${num(v, 0)}`))} />
      <Row k={tr('cp.growth')} {...ind('gdpGrowth', (v) => pct(v, 1))} />
      <Row k={tr('cp.inflation')} {...ind('inflation', (v) => pct(v, 1))} />
      <Row k={tr('cp.unemployment')} {...ind('unemployment', (v) => pct(v, 1))} />
      <Row k={tr('cp.debt')} {...ind('debt', (v) => `${pct(v, 0)} ${ofGdp}`)} />
      <Row k={tr('cp.military')} {...ind('military', (v) => `${pct(v, 1)} ${ofGdp}`)} />
      <Row
        k={tr('cp.fx')}
        v={
          p.meta.currencies[0]?.code === 'USD'
            ? tr('cp.usesUsd')
            : p.fx
              ? `1 USD = ${num(p.fx.perUsd, 3)} ${p.fx.code}`
              : gap('open.er-api.com', !!p.fxFailed)
        }
        note={p.fx && p.fx.code !== 'USD' ? tr('cp.live') : undefined}
      />
      <div className="cp-src">{tr('cp.srcEconomy')}</div>
    </div>
  );
}
