// Neutral country panel: basic facts and the current situation first, with
// tabs for government, news, threat picture, economy — and the deals &
// investment dossier where one exists.
import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../state/AppContext';
import { useWorld } from '../state/WorldContext';
import {
  CATEGORY_LABELS,
  THREAT_COLORS,
  ago,
  getCountry,
  getCountryGov,
  type CountryProfile,
  type Leader,
  type ThreatCategory,
} from '../services/world';
import { Hemicycle } from './Hemicycle';
import { Flag } from './Flag';

type Tab = 'overview' | 'government' | 'news' | 'situation' | 'economy' | 'deals';

const profileCache = new Map<string, { at: number; p: CountryProfile }>();

// ---- formatting ------------------------------------------------------------
const fmtBig = (v?: number, prefix = '') => {
  if (v == null) return '—';
  if (v >= 1e12) return `${prefix}${(v / 1e12).toFixed(2)} T`;
  if (v >= 1e9) return `${prefix}${(v / 1e9).toFixed(1)} B`;
  if (v >= 1e6) return `${prefix}${(v / 1e6).toFixed(1)} M`;
  if (v >= 1e3) return `${prefix}${(v / 1e3).toFixed(0)} K`;
  return `${prefix}${Math.round(v)}`;
};
const fmtPct = (v?: number) => (v == null ? '—' : `${v >= 0 ? '' : ''}${v.toFixed(1)}%`);
const fmtArea = (v: number) => `${v >= 1e6 ? `${(v / 1e6).toFixed(2)} M` : v >= 1e3 ? `${Math.round(v / 1e3)} K` : v} km²`;

// WMO weather codes → label + glyph.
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
  const { panelIso3, closePanel, openPanel, hasDossier, openDossier } = useApp();
  const { byIso3, threat: threatMap } = useWorld();
  const [tab, setTab] = useState<Tab>('overview');
  const [p, setP] = useState<CountryProfile | null>(null);
  const [err, setErr] = useState(false);
  const [govPending, setGovPending] = useState(false);

  useEffect(() => {
    if (!panelIso3) return;
    const iso = panelIso3;
    setTab('overview');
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
  const name = p?.meta.name ?? idx?.name ?? panelIso3;
  const t = p?.threat ?? (threatMap[panelIso3] ? { ...threatMap[panelIso3], split: null } : null);
  const tColor = t ? THREAT_COLORS[t.level] : 'var(--faint)';
  const dossierName = name === 'United States' ? 'United States of America' : name;
  const showDeals = hasDossier(dossierName);

  const tabs: [Tab, string][] = [
    ['overview', 'Overview'],
    ['government', 'Government'],
    ['news', 'News'],
    ['situation', 'Situation'],
    ['economy', 'Economy'],
  ];
  if (showDeals) tabs.push(['deals', 'Deals & Investment']);

  return (
    <aside className="cpanel glass" aria-label={`${name} country panel`}>
      <div className="cp-head">
        <div className="cp-kicker">
          COUNTRY · {panelIso3}
          {t && (
            <>
              {' '}
              · <span style={{ color: tColor }}>THREAT {t.score}</span>
            </>
          )}
        </div>
        <button className="cp-close" onClick={closePanel} aria-label="Close panel">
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
          {localTime && <> · Local {localTime}</>}
        </div>

        {t && (
          <div className="cp-threat">
            <div className="cp-threat-row">
              <span className="cp-threat-k">Threat score</span>
              <span className="cp-threat-v" style={{ color: tColor }}>
                {t.score}
              </span>
              <span className="cp-threat-l">
                <span className="cp-dot" style={{ background: tColor }} />
                {t.level}
              </span>
            </div>
            <div className="cp-bar">
              <div className="cp-bar-fill" style={{ width: `${t.score}%`, background: tColor }} />
            </div>
          </div>
        )}

        {p?.government && (p.government.headOfState || p.government.headOfGovernment) && (
          <div className="cp-leaders">
            {p.government.headOfState && <LeaderChip l={p.government.headOfState} role="State" />}
            {p.government.headOfGovernment &&
              p.government.headOfGovernment.wikidata !== p.government.headOfState?.wikidata && (
                <LeaderChip l={p.government.headOfGovernment} role="Government" />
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
        {err && <div className="cp-empty">Couldn’t load this country right now. Try again in a moment.</div>}
        {!p && !err && <Skeleton />}
        {p && tab === 'overview' && <Overview p={p} onBorder={openPanel} byIso3={byIso3} />}
        {p && tab === 'government' && <Government p={p} pending={govPending} />}
        {p && tab === 'news' && <News p={p} />}
        {p && tab === 'situation' && <Situation p={p} />}
        {p && tab === 'economy' && <Economy p={p} />}
        {p && tab === 'deals' && (
          <div className="cp-sec">
            <div className="cp-sechd">Deals &amp; investment</div>
            <p className="cp-note">
              Market signals, regulatory intelligence, opportunities and the wealth-flow read for {name}.
            </p>
            <button className="cp-cta" onClick={() => openDossier(dossierName)}>
              Open the deals &amp; investment dossier →
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

function LeaderChip({ l, role }: { l: Leader; role: string }) {
  return (
    <a className="cp-leader" href={`https://www.wikidata.org/wiki/${l.wikidata}`} target="_blank" rel="noreferrer">
      {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span className="cp-leader-ph">{l.name[0]}</span>}
      <span>
        <span className="cp-leader-n">{l.name}</span>
        <span className="cp-leader-r">
          {l.office} · {role}
        </span>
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

function Overview({
  p,
  onBorder,
  byIso3,
}: {
  p: CountryProfile;
  onBorder: (iso3: string) => void;
  byIso3: Record<string, { name: string; flag: string }>;
}) {
  const ind = p.indicators ?? {};
  const w = p.weather;
  return (
    <>
      <div className="cp-sec">
        <div className="cp-region">
          {p.meta.region}
          {p.meta.subregion ? ` / ${p.meta.subregion}` : ''}
        </div>
        <Row k="Capital" v={p.government?.capital?.name ?? (p.meta.capital || '—')} />
        <Row k="Population" v={fmtBig(ind.population?.value)} note={ind.population?.year} />
        <Row k="Land area" v={fmtArea(p.meta.area)} />
        <Row k="GDP" v={fmtBig(ind.gdp?.value, '$')} note={ind.gdp?.year} />
        <Row k="Govt debt" v={ind.debt ? `${ind.debt.value.toFixed(0)}% of GDP` : '—'} note={ind.debt?.year} />
        <Row k="Currency" v={p.meta.currencies.map((c) => `${c.code}`).join(', ') || '—'} />
        <Row
          k="USD rate"
          v={p.fx ? (p.fx.code === 'USD' ? '—' : `1 ${p.fx.code} = $${p.fx.usd < 0.01 ? p.fx.usd.toPrecision(2) : p.fx.usd.toFixed(3)}`) : '—'}
          note={p.fx && p.fx.code !== 'USD' ? 'LIVE' : undefined}
        />
        <Row k="Languages" v={p.meta.languages.join(', ') || '—'} />
        <Row k="System" v={p.government?.system[0] ?? '—'} />
      </div>

      {w && (
        <div className="cp-sec">
          <div className="cp-sechd">Capital weather · {p.weatherAt}</div>
          <div className="cp-wx">
            <span className="cp-wx-i">{wx(w.code).icon}</span>
            <span className="cp-wx-t">{w.tempC.toFixed(1)}°C</span>
            <span className="cp-wx-l">{wx(w.code).label}</span>
          </div>
          <div className="cp-wxgrid">
            <Row k="Wind" v={`${Math.round(w.windKmh)} km/h ${compass(w.windDir)}`} />
            <Row k="Humidity" v={`${w.humidity}%`} />
            <Row k="Precip" v={`${w.precipMm} mm`} />
            <Row k="Clouds" v={`${w.cloud}%`} />
          </div>
          <div className="cp-wxdays">
            {w.daily.map((d) => (
              <div className="cp-wxday" key={d.date}>
                <span className="cp-wxday-d">
                  {new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}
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
          <div className="cp-sechd">Neighbours</div>
          <div className="cp-chips">
            {p.meta.borders.map((b) => (
              <button className="cp-chip" key={b} onClick={() => onBorder(b)}>
                <Flag iso3={b} size={11} /> {byIso3[b]?.name ?? b}
              </button>
            ))}
          </div>
        </div>
      )}

      {p.headlines.length > 0 && (
        <div className="cp-sec">
          <div className="cp-sechd">Latest</div>
          <HeadlineList items={p.headlines.slice(0, 5)} />
        </div>
      )}
    </>
  );
}

function Government({ p, pending }: { p: CountryProfile; pending: boolean }) {
  const g = p.government;
  if (!g && pending) return <Skeleton />;
  if (!g) return <div className="cp-empty">No government data available for this country.</div>;
  return (
    <>
      <div className="cp-sec">
        <div className="cp-sechd">Government</div>
        <Row k="System" v={g.system.join(' · ') || '—'} />
        {g.headOfState && <LeaderCard l={g.headOfState} role="Head of state" />}
        {g.headOfGovernment && g.headOfGovernment.wikidata !== g.headOfState?.wikidata && (
          <LeaderCard l={g.headOfGovernment} role="Head of government" />
        )}
      </div>
      {g.legislature && (
        <div className="cp-sec">
          <div className="cp-sechd">Legislature · {g.legislature.name}</div>
          {g.legislature.chambers.length === 0 && <div className="cp-note">No chamber data.</div>}
          {g.legislature.chambers.map((c) => (
            <div className="cp-chamber" key={c.wikidata}>
              <div className="cp-chamber-hd">
                <span>{c.name}</span>
                <span className="cp-faint">{c.seats ? `${c.seats} seats` : ''}</span>
              </div>
              {c.seats ? <Hemicycle seats={c.seats} parties={c.parties} /> : null}
              {c.seats && c.parties.length === 0 && (
                <div className="cp-note">Party breakdown not available for this chamber.</div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="cp-src">Source: Wikidata</div>
    </>
  );
}

function LeaderCard({ l, role }: { l: Leader; role: string }) {
  return (
    <a className="cp-lcard" href={`https://www.wikidata.org/wiki/${l.wikidata}`} target="_blank" rel="noreferrer">
      {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span className="cp-leader-ph">{l.name[0]}</span>}
      <span>
        <span className="cp-lcard-r">{role.toUpperCase()}</span>
        <span className="cp-lcard-n">{l.name}</span>
        <span className="cp-lcard-o">{l.office}</span>
      </span>
      <span className="cp-ext">↗</span>
    </a>
  );
}

function HeadlineList({ items }: { items: CountryProfile['headlines'] }) {
  return (
    <div className="cp-news">
      {items.map((h) => (
        <a className="cp-nitem" key={h.url || h.title} href={h.url} target="_blank" rel="noreferrer">
          <span className="cp-nmeta">
            {h.source} · {ago(h.publishedMs)}
            {h.categories.map((c) => (
              <span className={`cp-ncat c-${c}`} key={c}>
                {CATEGORY_LABELS[c]}
              </span>
            ))}
          </span>
          <span className="cp-ntitle">{h.title}</span>
        </a>
      ))}
    </div>
  );
}

function News({ p }: { p: CountryProfile }) {
  if (p.headlines.length === 0) return <div className="cp-empty">No recent coverage found.</div>;
  return (
    <div className="cp-sec">
      <div className="cp-sechd">
        Last 3 days · {p.headlines.length} stories
        {p.pulseAt && <span className="cp-faint"> · updated {ago(p.pulseAt)}</span>}
      </div>
      <HeadlineList items={p.headlines} />
    </div>
  );
}

function Situation({ p }: { p: CountryProfile }) {
  const t = p.threat;
  if (!t) return <div className="cp-empty">No threat reading yet — the sweep hasn’t reached this country.</div>;
  const flagged = p.headlines.filter((h) => h.categories.length > 0);
  const cats = Object.keys(CATEGORY_LABELS) as ThreatCategory[];
  return (
    <>
      <div className="cp-sec">
        <div className="cp-sechd">Threat picture</div>
        <p className="cp-note">
          Share of the last 3 days’ coverage flagged per category ({t.flagged} of {t.total} stories flagged).
        </p>
        {cats.map((c) => (
          <div className="cp-split" key={c}>
            <span className="cp-split-k">{CATEGORY_LABELS[c]}</span>
            <span className="cp-split-bar">
              <span className={`cp-split-fill c-${c}`} style={{ width: `${Math.min(100, t.split[c])}%` }} />
            </span>
            <span className="cp-split-v">{t.split[c]}%</span>
          </div>
        ))}
      </div>
      <div className="cp-sec">
        <div className="cp-sechd">What’s driving it</div>
        {flagged.length ? (
          <HeadlineList items={flagged} />
        ) : (
          <div className="cp-note">No conflict, unrest or crisis coverage in the current window.</div>
        )}
      </div>
    </>
  );
}

function Economy({ p }: { p: CountryProfile }) {
  const i = p.indicators ?? {};
  return (
    <div className="cp-sec">
      <div className="cp-sechd">Economy</div>
      <Row k="GDP" v={fmtBig(i.gdp?.value, '$')} note={i.gdp?.year} />
      <Row k="GDP per capita" v={i.gdpPerCapita ? `$${Math.round(i.gdpPerCapita.value).toLocaleString()}` : '—'} note={i.gdpPerCapita?.year} />
      <Row k="GDP growth" v={fmtPct(i.gdpGrowth?.value)} note={i.gdpGrowth?.year} />
      <Row k="Inflation" v={fmtPct(i.inflation?.value)} note={i.inflation?.year} />
      <Row k="Unemployment" v={fmtPct(i.unemployment?.value)} note={i.unemployment?.year} />
      <Row k="Govt debt" v={i.debt ? `${i.debt.value.toFixed(0)}% of GDP` : '—'} note={i.debt?.year} />
      <Row k="Military spend" v={i.military ? `${i.military.value.toFixed(1)}% of GDP` : '—'} note={i.military?.year} />
      <Row
        k="Exchange rate"
        v={p.fx && p.fx.code !== 'USD' ? `1 USD = ${p.fx.perUsd.toLocaleString(undefined, { maximumFractionDigits: 3 })} ${p.fx.code}` : '—'}
        note={p.fx && p.fx.code !== 'USD' ? 'LIVE' : undefined}
      />
      <div className="cp-src">Sources: World Bank, open.er-api.com</div>
    </div>
  );
}
