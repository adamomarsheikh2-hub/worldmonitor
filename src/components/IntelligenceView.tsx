// Intelligence dashboard.
// Renders the live WFVI board, the alert stack and policy-passage predictions,
// all driven by the backend intelligence layer (spec §3, §5, §6, §7).
import { useRef, useState } from 'react';
import { ESC_LAYER, useDialogFocus, useEscape } from '../lib/useEscape';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { SourceLink } from './SourceLink';
import { useLang } from '../i18n';
import { useCountryName, useTerm, useWfviText } from '../lib/terms';
import type { Alert, PolicyPassage, TierGroup, WfviResult } from '../services/api';

const ALERT_COLOR: Record<string, string> = {
  Critical: '#ff2d55',
  High: '#ff5a3c',
  Medium: '#f2a33c',
  Low: '#37b26b',
};

function wfviColor(v: number): string {
  if (v >= 70) return '#ff5a3c';
  if (v >= 40) return '#f2a33c';
  return '#37b26b';
}

function Sparkline({ points, color }: { points: number[]; color: string }) {
  const T = useTerm();
  // Points are recorded daily readings only (no generated history).
  if (!points || points.length < 2) return <span className="ig-spark-empty">{T('Trend builds up over days')}</span>;
  const w = 90;
  const h = 26;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = Math.max(1, max - min);
  const step = w / (points.length - 1);
  const d = points
    .map((p, i) => `${(i * step).toFixed(1)},${(h - ((p - min) / span) * (h - 4) - 2).toFixed(1)}`)
    .join(' ');
  return (
    <svg className="ig-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      <title>{`WFVI, ${points.length} ${T('recorded daily readings')}`}</title>
      <polyline points={d} fill="none" stroke={color} strokeWidth={1.6} />
    </svg>
  );
}


function AlertBoard({ alerts, onOpen }: { alerts: Alert[]; onOpen: (c: string) => void }) {
  const T = useTerm();
  const country = useCountryName();
  const why = useWfviText();
  if (alerts.length === 0)
    return <div className="ig-empty">{T('No active alerts — all monitored markets at baseline.')}</div>;
  return (
    <div className="ig-alerts">
      {alerts.map((a) => (
        <button
          key={a.id}
          className="ig-alert"
          style={{ borderLeftColor: ALERT_COLOR[a.level] }}
          onClick={() => onOpen(a.country)}
        >
          <div className="ig-alert-top">
            <span className="ig-alert-badge" style={{ background: ALERT_COLOR[a.level] }}>
              {T(a.level)}
            </span>
            <span className="ig-alert-country">{country(a.country)}</span>
            <span className="ig-alert-wfvi">
              WFVI {a.wfvi}
              {a.delta !== 0 && (
                <span className={a.delta > 0 ? 'ig-up' : 'ig-down'}>
                  {' '}
                  {a.delta > 0 ? '▲' : '▼'}
                  {Math.abs(a.delta)}
                </span>
              )}
              {a.velocity && <span className="ig-velo"> ⚡ {T('velocity')}</span>}
            </span>
          </div>
          <div className="ig-alert-just">{why(a.justification, a.country)}</div>
        </button>
      ))}
    </div>
  );
}

function TierBoard({ tiers, wfvi, onOpen }: { tiers: TierGroup[]; wfvi: WfviResult[]; onOpen: (c: string) => void }) {
  const wByCountry = new Map(wfvi.map((w) => [w.country, w]));
  const T = useTerm();
  const country = useCountryName();
  return (
    <div className="ig-tiers">
      {tiers.map((t) => (
        <div className="ig-tier" key={t.tier}>
          <div className="ig-tier-hd">{T(t.label)}</div>
          <div className="ig-tier-grid">
            {t.countries.map((c) => {
              const w = wByCountry.get(c.name);
              return (
                <div className="ig-tcard" key={c.name} onClick={() => onOpen(c.name)} role="button" tabIndex={0}>
                  <div className="ig-tcard-top">
                    <span className="ig-tcard-name">{country(c.name)}</span>
                    <span className="ig-tcard-score" style={{ color: wfviColor(c.wfvi) }}>
                      {c.wfvi}
                    </span>
                  </div>
                  <div className="ig-tcard-struct">{c.structures.map(T).join(' · ')}</div>
                  {w && <Sparkline points={w.trend} color={wfviColor(c.wfvi)} />}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function PolicyPassageList({ items }: { items: PolicyPassage[] }) {
  const T = useTerm();
  const country = useCountryName();
  if (items.length === 0) return <div className="ig-empty">{T('No pending policy of note.')}</div>;
  return (
    <div className="ig-policies">
      {items.map((p, i) => (
        <div className="ig-policy" key={p.title + i}>
          {p.probability != null && (
            <div className="ig-policy-prob" style={{ color: wfviColor(p.probability) }}>
              {p.probability}%
            </div>
          )}
          <div className="ig-policy-main">
            <div className="ig-policy-title">
              {p.url ? (
                <SourceLink to={{ url: p.url, title: p.title, source: p.source }}>{p.title}</SourceLink>
              ) : (
                p.title
              )}
            </div>
            <div className="ig-policy-meta">
              <span className="ig-chip">{country(p.country)}</span>
              <span className="ig-chip">{T(p.policyType)}</span>
              {p.stage && <span className="ig-chip">{T(p.stage)}</span>}
              {p.source && <span>{p.source}</span>}
              {p.estimatedEnactment && <span>{T('Est.')} {p.estimatedEnactment}</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}


export function IntelligenceView() {
  const { intelOpen, closeIntel, selectCountry } = useApp();
  const { wfvi, alerts, predictions, tiers, updatedAt, live } = useData();
  const { lang, ago: since } = useLang();
  const T = useTerm();
  const country = useCountryName();
  const [q, setQ] = useState('');
  const [tierSel, setTierSel] = useState<'all' | 'alerts' | 0 | 1 | 2 | 3>('all');
  useEscape(intelOpen, ESC_LAYER.intel, closeIntel);
  const dlg = useRef<HTMLDivElement>(null);
  useDialogFocus(intelOpen, dlg);

  if (!intelOpen) return null;

  const openCountry = (name: string) => {
    closeIntel();
    selectCountry(name);
  };

  const ago = since(updatedAt);
  const critical = alerts.filter((a) => a.level === 'Critical' || a.level === 'High').length;

  // ---- Search + tier filtering across every panel ----
  const ql = q.trim().toLowerCase();
  const alertCountries = new Set(alerts.map((a) => a.country));
  const tierByCountry = new Map(wfvi.map((w) => [w.country, w.tier]));
  const tierOf = (name: string) => tierByCountry.get(name) ?? 1;
  const nameHit = (name: string) => !ql || name.toLowerCase().includes(ql) || country(name).toLowerCase().includes(ql);
  const tierHit = (name: string, tier: number) =>
    tierSel === 'all' || (tierSel === 'alerts' ? alertCountries.has(name) : tier === tierSel);
  const keep = (name: string, tier: number) => nameHit(name) && tierHit(name, tier);
  const filtering = ql !== '' || tierSel !== 'all';

  const fAlerts = alerts.filter((a) => keep(a.country, a.tier));
  const fTiers = tiers
    .map((g) => ({ ...g, countries: g.countries.filter((c) => keep(c.name, g.tier)) }))
    .filter((g) => g.countries.length > 0);
  const fPolicy = (predictions?.policyPassage ?? []).filter((p) => keep(p.country, tierOf(p.country)));

  return (
    <div className="ig-overlay" ref={dlg} role="dialog" aria-modal="true" aria-label={T('Intelligence')} tabIndex={-1}>
      <div className="ig-wrap">
        <button className="ig-close" onClick={closeIntel}>
          ← {lang === 'de' ? 'Globus' : 'Globe'}
        </button>
        <div className="ig-hero">
          <div className="ig-hero-main">
            <div className="ig-hero-title">{T('Intelligence')}</div>
            <div className="ig-hero-sub">{T('WFVI live scoring · alerts · policy passage')} · {wfvi.length} {T('jurisdictions')}</div>
          </div>
          <div className="ig-hero-stats">
            <div className="ig-hero-stat">
              <div className="ig-hero-num" style={{ color: critical ? '#ff5a3c' : '#37b26b' }}>
                {critical}
              </div>
              <div className="ig-hero-lbl">{T('High / Critical')}</div>
            </div>
            <div className="ig-hero-stat">
              <div className="ig-hero-num">{alerts.length}</div>
              <div className="ig-hero-lbl">{T('Active Alerts')}</div>
            </div>
            <div className="ig-hero-stat">
              <div className="ig-hero-num ig-live">
                <span className={`ig-dot ${live ? 'on' : ''}`} />
                {ago}
              </div>
              <div className="ig-hero-lbl">{T('Last refresh')}</div>
            </div>
          </div>
        </div>

        <div className="ig-filters">
          <label className="ig-search">
            <span className="ig-search-icon">⌕</span>
            <input
              type="text"
              placeholder={T('Search countries…')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button className="ig-search-clear" onClick={() => setQ('')} aria-label={T('Clear search')}>
                ×
              </button>
            )}
          </label>
          <div className="ig-fchips">
            {(
              [
                ['all', 'All'],
                ['alerts', 'In Alert'],
                [1, 'Tier 1'],
                [2, 'Tier 2'],
                [3, 'Tier 3'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={String(k)}
                className={`ig-fchip ${tierSel === k ? 'on' : ''}`}
                onClick={() => setTierSel(k)}
              >
                {T(label)}
              </button>
            ))}
          </div>
          {filtering && (
            <span className="ig-filter-count">
              {fTiers.reduce((n, g) => n + g.countries.length, 0)} {T('match')}
            </span>
          )}
        </div>

        {!live && (
          <div className="ig-warming">
            {T('Acquiring global intelligence — the first ingest cycle is running. Live WFVI, alerts and policy predictions will populate within a minute.')}
          </div>
        )}

        <div className="ig-grid">
          <section className="ig-panel ig-span2">
            <div className="ig-panel-hd">
              <span>{T('Alert Board')}</span>
              <span className="ig-panel-sub">{T('WFVI threshold + velocity triggers')}</span>
            </div>
            <AlertBoard alerts={fAlerts} onOpen={openCountry} />
          </section>

          <section className="ig-panel ig-span2">
            <div className="ig-panel-hd">
              <span>{T('Wealth Flight Vulnerability Index — by target-market tier')}</span>
              <span className="ig-panel-sub">{T('0.40 Policy · 0.25 Social · 0.20 Corporate · 0.15 Macro')}</span>
            </div>
            {fTiers.length ? (
              <TierBoard tiers={fTiers} wfvi={wfvi} onOpen={openCountry} />
            ) : (
              <div className="ig-empty">{T('No jurisdictions match the current filter.')}</div>
            )}
          </section>

          <section className="ig-panel ig-span2">
            <div className="ig-panel-hd">
              <span>{T('Policy Passage Prediction')}</span>
              <span className="ig-panel-sub">{T('Likelihood pending wealth policy is enacted')}</span>
            </div>
            <PolicyPassageList items={fPolicy} />
          </section>
        </div>
      </div>
    </div>
  );
}
