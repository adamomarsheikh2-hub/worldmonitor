// Abu Dhabi Global Intelligence Platform — the command dashboard.
// Renders the live WFVI board, alert stack, capital-destination and
// policy-passage predictions, the Flight-Risk target list and capital-flow
// links, all driven by the backend intelligence layer (spec §3, §5, §6, §7).
import { useState } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import type {
  Alert,
  CapitalDestination,
  FlowLink,
  PolicyPassage,
  TargetEntity,
  TierGroup,
  WfviResult,
} from '../services/api';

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
  if (!points || points.length < 2) return <span className="ig-spark-empty" />;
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
      <polyline points={d} fill="none" stroke={color} strokeWidth={1.6} />
    </svg>
  );
}

function Meter({ value, color, label }: { value: number; color: string; label?: string }) {
  return (
    <div className="ig-meter" title={`${value}`}>
      <div className="ig-meter-track">
        <div className="ig-meter-fill" style={{ width: `${value}%`, background: color }} />
      </div>
      {label && <span className="ig-meter-lbl">{label}</span>}
    </div>
  );
}

function AlertBoard({ alerts, onOpen }: { alerts: Alert[]; onOpen: (c: string) => void }) {
  if (alerts.length === 0)
    return <div className="ig-empty">No active alerts — all monitored markets at baseline.</div>;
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
              {a.level}
            </span>
            <span className="ig-alert-country">{a.country}</span>
            <span className="ig-alert-wfvi">
              WFVI {a.wfvi}
              {a.delta !== 0 && (
                <span className={a.delta > 0 ? 'ig-up' : 'ig-down'}>
                  {' '}
                  {a.delta > 0 ? '▲' : '▼'}
                  {Math.abs(a.delta)}
                </span>
              )}
              {a.velocity && <span className="ig-velo"> ⚡ velocity</span>}
            </span>
          </div>
          <div className="ig-alert-just">{a.justification}</div>
        </button>
      ))}
    </div>
  );
}

function TierBoard({ tiers, wfvi, onOpen }: { tiers: TierGroup[]; wfvi: WfviResult[]; onOpen: (c: string) => void }) {
  const wByCountry = new Map(wfvi.map((w) => [w.country, w]));
  return (
    <div className="ig-tiers">
      {tiers.map((t) => (
        <div className="ig-tier" key={t.tier}>
          <div className="ig-tier-hd">{t.label}</div>
          <div className="ig-tier-grid">
            {t.countries.map((c) => {
              const w = wByCountry.get(c.name);
              return (
                <div className="ig-tcard" key={c.name} onClick={() => onOpen(c.name)} role="button" tabIndex={0}>
                  <div className="ig-tcard-top">
                    <span className="ig-tcard-name">{c.name}</span>
                    <span className="ig-tcard-score" style={{ color: wfviColor(c.wfvi) }}>
                      {c.wfvi}
                    </span>
                  </div>
                  <div className="ig-tcard-meta">
                    <span>UHNWI {c.uhnwi}</span>
                    <span>HNWI {c.hnwi}</span>
                  </div>
                  <div className={`ig-flow ig-flow-${c.flowDir}`}>{c.netFlow}</div>
                  <div className="ig-tcard-struct">{c.structures.join(' · ')}</div>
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

function CapitalDest({ items }: { items: CapitalDestination[] }) {
  if (items.length === 0) return <div className="ig-empty">No outflow markets in alert.</div>;
  return (
    <div className="ig-preds">
      {items.slice(0, 6).map((d) => (
        <div className="ig-pred" key={d.origin}>
          <div className="ig-pred-hd">
            <span>{d.origin}</span>
            <span className="ig-ad-pos">
              Abu Dhabi #{d.abuDhabi.rank} · {d.abuDhabi.probability}%
            </span>
          </div>
          <div className="ig-dest-bars">
            {d.destinations.map((dest) => {
              const isAD = dest.name.startsWith('Abu Dhabi');
              return (
                <div className={`ig-dest ${isAD ? 'ig-dest-ad' : ''}`} key={dest.name}>
                  <span className="ig-dest-name">{dest.name}</span>
                  <div className="ig-dest-track">
                    <div
                      className="ig-dest-fill"
                      style={{ width: `${Math.min(100, dest.probability * 2.6)}%`, background: isAD ? '#37b26b' : 'rgba(255,255,255,0.28)' }}
                    />
                  </div>
                  <span className="ig-dest-pct">{dest.probability}%</span>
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
  if (items.length === 0) return <div className="ig-empty">No pending policy of note.</div>;
  return (
    <div className="ig-policies">
      {items.map((p, i) => (
        <div className="ig-policy" key={p.title + i}>
          <div className="ig-policy-prob" style={{ color: wfviColor(p.probability) }}>
            {p.probability}%
          </div>
          <div className="ig-policy-main">
            <div className="ig-policy-title">{p.title}</div>
            <div className="ig-policy-meta">
              <span className="ig-chip">{p.country}</span>
              <span className="ig-chip">{p.policyType}</span>
              <span>Est. {p.estimatedEnactment}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function TargetList({ targets, onOpen }: { targets: TargetEntity[]; onOpen: (c: string) => void }) {
  if (targets.length === 0) return <div className="ig-empty">Target list warming up…</div>;
  return (
    <div className="ig-targets">
      {targets.map((t, i) => (
        <div className="ig-target" key={t.name + i} onClick={() => onOpen(t.country)} role="button" tabIndex={0}>
          <span className="ig-target-rank">{String(i + 1).padStart(2, '0')}</span>
          <div className="ig-target-main">
            <div className="ig-target-name">{t.name}</div>
            <div className="ig-target-note">
              <span className="ig-chip">{t.type}</span> {t.country} — {t.note}
            </div>
          </div>
          <div className="ig-target-scores">
            <div className="ig-ts">
              <span>Flight</span>
              <Meter value={t.flightRisk} color={wfviColor(t.flightRisk)} label={`${t.flightRisk}`} />
            </div>
            <div className="ig-ts">
              <span>Expansion</span>
              <Meter value={t.expansionPropensity} color="#37b26b" label={`${t.expansionPropensity}`} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function FlowBoard({ flows }: { flows: FlowLink[] }) {
  if (flows.length === 0) return <div className="ig-empty">No estimated capital flows yet.</div>;
  const max = Math.max(...flows.map((f) => f.value), 1);
  const toAD = flows.filter((f) => f.target.startsWith('Abu Dhabi')).reduce((s, f) => s + f.value, 0);
  return (
    <>
      <div className="ig-flow-summary">
        Estimated capital in motion toward Abu Dhabi: <strong>{toAD.toLocaleString()}</strong> index units
      </div>
      <div className="ig-flowlist">
        {flows
          .slice()
          .sort((a, b) => b.value - a.value)
          .slice(0, 14)
          .map((f, i) => {
            const isAD = f.target.startsWith('Abu Dhabi');
            return (
              <div className="ig-flowrow" key={f.source + f.target + i}>
                <span className="ig-flow-src">{f.source}</span>
                <span className="ig-flow-arrow">→</span>
                <span className={`ig-flow-dst ${isAD ? 'ig-flow-dst-ad' : ''}`}>{f.target}</span>
                <div className="ig-flow-track">
                  <div
                    className="ig-flow-fill"
                    style={{ width: `${(f.value / max) * 100}%`, background: isAD ? '#37b26b' : 'rgba(255,255,255,0.22)' }}
                  />
                </div>
                <span className="ig-flow-val">{f.value.toLocaleString()}</span>
              </div>
            );
          })}
      </div>
    </>
  );
}

export function IntelligenceView() {
  const { intelOpen, closeIntel, selectCountry } = useApp();
  const { wfvi, alerts, predictions, targets, tiers, flows, updatedAt, live } = useData();
  const [q, setQ] = useState('');
  const [tierSel, setTierSel] = useState<'all' | 'alerts' | 0 | 1 | 2 | 3>('all');

  if (!intelOpen) return null;

  const openCountry = (name: string) => {
    closeIntel();
    selectCountry(name);
  };

  const ago = updatedAt ? `${Math.max(0, Math.round((Date.now() - updatedAt) / 60000))} min ago` : '—';
  const critical = alerts.filter((a) => a.level === 'Critical' || a.level === 'High').length;

  // ---- Search + tier filtering across every panel ----
  const ql = q.trim().toLowerCase();
  const alertCountries = new Set(alerts.map((a) => a.country));
  const tierByCountry = new Map(wfvi.map((w) => [w.country, w.tier]));
  const tierOf = (name: string) => tierByCountry.get(name) ?? 1;
  const nameHit = (name: string) => !ql || name.toLowerCase().includes(ql);
  const tierHit = (name: string, tier: number) =>
    tierSel === 'all' || (tierSel === 'alerts' ? alertCountries.has(name) : tier === tierSel);
  const keep = (name: string, tier: number) => nameHit(name) && tierHit(name, tier);
  const filtering = ql !== '' || tierSel !== 'all';

  const fAlerts = alerts.filter((a) => keep(a.country, a.tier));
  const fTiers = tiers
    .map((g) => ({ ...g, countries: g.countries.filter((c) => keep(c.name, g.tier)) }))
    .filter((g) => g.countries.length > 0);
  const fTargets = targets.filter(
    (t) => (nameHit(t.name) || nameHit(t.country)) && tierHit(t.country, t.tier),
  );
  const fCapDest = (predictions?.capitalDestinations ?? []).filter((d) => keep(d.origin, tierOf(d.origin)));
  const fPolicy = (predictions?.policyPassage ?? []).filter((p) => keep(p.country, tierOf(p.country)));
  const fFlows = flows.filter((f) => nameHit(f.source) || nameHit(f.target));

  return (
    <div className="ig-overlay">
      <div className="ig-wrap">
        <div className="ig-hero">
          <button className="ig-close" onClick={closeIntel}>
            ← Globe
          </button>
          <div className="ig-hero-main">
            <div className="ig-hero-title">Abu Dhabi Global Intelligence Platform</div>
            <div className="ig-hero-sub">
              Wealth-migration &amp; capital-flow monitor · WFVI live scoring · {wfvi.length} jurisdictions
            </div>
          </div>
          <div className="ig-hero-stats">
            <div className="ig-hero-stat">
              <div className="ig-hero-num" style={{ color: critical ? '#ff5a3c' : '#37b26b' }}>
                {critical}
              </div>
              <div className="ig-hero-lbl">High / Critical</div>
            </div>
            <div className="ig-hero-stat">
              <div className="ig-hero-num">{alerts.length}</div>
              <div className="ig-hero-lbl">Active Alerts</div>
            </div>
            <div className="ig-hero-stat">
              <div className="ig-hero-num ig-live">
                <span className={`ig-dot ${live ? 'on' : ''}`} />
                {ago}
              </div>
              <div className="ig-hero-lbl">Last refresh</div>
            </div>
          </div>
        </div>

        <div className="ig-filters">
          <label className="ig-search">
            <span className="ig-search-icon">⌕</span>
            <input
              type="text"
              placeholder="Search countries, entities…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button className="ig-search-clear" onClick={() => setQ('')} aria-label="Clear search">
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
                {label}
              </button>
            ))}
          </div>
          {filtering && (
            <span className="ig-filter-count">
              {fTiers.reduce((n, g) => n + g.countries.length, 0)} match
            </span>
          )}
        </div>

        {!live && (
          <div className="ig-warming">
            Acquiring global intelligence — the first ingest cycle is running. Live WFVI, alerts and
            predictions will populate within a minute.
          </div>
        )}

        <div className="ig-grid">
          <section className="ig-panel ig-span2">
            <div className="ig-panel-hd">
              <span>Alert Board</span>
              <span className="ig-panel-sub">WFVI threshold + velocity triggers</span>
            </div>
            <AlertBoard alerts={fAlerts} onOpen={openCountry} />
          </section>

          <section className="ig-panel ig-span2">
            <div className="ig-panel-hd">
              <span>Wealth Flight Vulnerability Index — by target-market tier</span>
              <span className="ig-panel-sub">0.40 Policy · 0.25 Social · 0.20 Corporate · 0.15 Macro</span>
            </div>
            {fTiers.length ? (
              <TierBoard tiers={fTiers} wfvi={wfvi} onOpen={openCountry} />
            ) : (
              <div className="ig-empty">No jurisdictions match the current filter.</div>
            )}
          </section>

          <section className="ig-panel">
            <div className="ig-panel-hd">
              <span>Capital Destination Prediction</span>
              <span className="ig-panel-sub">Where outflow capital is heading — Abu Dhabi's position</span>
            </div>
            <CapitalDest items={fCapDest} />
          </section>

          <section className="ig-panel">
            <div className="ig-panel-hd">
              <span>Policy Passage Prediction</span>
              <span className="ig-panel-sub">Likelihood pending wealth policy is enacted</span>
            </div>
            <PolicyPassageList items={fPolicy} />
          </section>

          <section className="ig-panel ig-span2">
            <div className="ig-panel-hd">
              <span>Target List — Flight Risk &amp; Expansion Propensity</span>
              <span className="ig-panel-sub">Family offices / UHNWIs ranked (illustrative roster)</span>
            </div>
            <TargetList targets={fTargets} onOpen={openCountry} />
          </section>

          <section className="ig-panel ig-span2">
            <div className="ig-panel-hd">
              <span>Estimated Capital Flows</span>
              <span className="ig-panel-sub">Origin → destination, weighted by WFVI &amp; migration corridors</span>
            </div>
            <FlowBoard flows={fFlows} />
          </section>
        </div>
      </div>
    </div>
  );
}
