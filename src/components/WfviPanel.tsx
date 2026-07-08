// Country-profile intelligence panel (spec §7.1): WFVI gauge + alert banner,
// sub-score breakdown, Abu Dhabi capital-destination position, classified
// policy events, wealth-concentration figures, sector mix and AD exposure.
// Injected into the country dossier; renders only when backend WFVI is present.
import { useData } from '../state/DataContext';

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

function Gauge({ value, level }: { value: number; level: string }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const dash = (value / 100) * c;
  const col = wfviColor(value);
  return (
    <div className="wf-gauge">
      <svg viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={col}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
          transform="rotate(-90 60 60)"
        />
        <text x="60" y="56" className="wf-gauge-num" fill={col}>
          {value}
        </text>
        <text x="60" y="76" className="wf-gauge-lbl">
          WFVI
        </text>
      </svg>
      <span className="wf-level" style={{ background: ALERT_COLOR[level] }}>
        {level}
      </span>
    </div>
  );
}

function SubBar({ label, weight, value, color }: { label: string; weight: string; value: number; color: string }) {
  return (
    <div className="wf-sub">
      <div className="wf-sub-top">
        <span>
          {label} <em>{weight}</em>
        </span>
        <span style={{ color }}>{value}</span>
      </div>
      <div className="wf-sub-track">
        <div className="wf-sub-fill" style={{ width: `${value}%`, background: color }} />
      </div>
    </div>
  );
}

export function WfviPanel({ country }: { country: string }) {
  const { wfviFor, profileFor } = useData();
  const w = wfviFor(country);
  const p = profileFor(country);
  if (!w) return null;

  return (
    <div className="wfpanel">
      <div className="wf-hdr">
        <span className="wf-hdr-k">Abu Dhabi Intelligence · Wealth Flight Vulnerability</span>
      </div>

      <div className="wf-main">
        <Gauge value={w.wfvi} level={w.alertLevel} />

        <div className="wf-center">
          <div className="wf-just">
            {w.justification}
            {w.delta !== 0 && (
              <span className={w.delta > 0 ? 'wf-up' : 'wf-down'}>
                {' '}
                {w.delta > 0 ? '▲' : '▼'}
                {Math.abs(w.delta)} vs last cycle
              </span>
            )}
            {w.velocityTriggered && <span className="wf-velo"> ⚡ velocity trigger</span>}
          </div>
          <div className="wf-subs">
            <SubBar label="Policy Risk" weight="40%" value={w.sub.policyRisk} color="#c26bff" />
            <SubBar label="Social Sentiment" weight="25%" value={w.sub.socialSentiment} color="#4aa8ff" />
            <SubBar label="Corporate Restructuring" weight="20%" value={w.sub.corporateRestructuring} color="#39c0b0" />
            <SubBar label="Macro Stability" weight="15%" value={w.sub.macroStability} color="#f2a33c" />
          </div>
        </div>

        {p && (
          <div className="wf-wealth">
            <div className="wf-wealth-row">
              <span>UHNWI ($30M+)</span>
              <strong>{p.wealth.uhnwi}</strong>
            </div>
            <div className="wf-wealth-row">
              <span>HNWI ($1M+)</span>
              <strong>{p.wealth.hnwi}</strong>
            </div>
            <div className="wf-wealth-row">
              <span>2025 net flow</span>
              <strong className={`wf-flow-${p.wealth.flowDir}`}>{p.wealth.netFlow}</strong>
            </div>
            <div className="wf-wealth-row">
              <span>Structures</span>
              <strong>{p.wealth.structures.join(', ')}</strong>
            </div>
            {p.registry && (
              <div className="wf-wealth-row">
                <span>Registry watched</span>
                <strong>{p.registry}</strong>
              </div>
            )}
          </div>
        )}
      </div>

      {p && (
        <div className="wf-lower">
          {p.capitalDestination && (
            <div className="wf-block">
              <div className="wf-block-hd">Capital Destination · Abu Dhabi position</div>
              <div className="wf-ad">
                Abu Dhabi ranks <strong>#{p.capitalDestination.abuDhabi.rank}</strong> at{' '}
                <strong>{p.capitalDestination.abuDhabi.probability}%</strong> of predicted outflow
              </div>
              <div className="wf-dests">
                {p.capitalDestination.destinations.slice(0, 5).map((d) => {
                  const isAD = d.name.startsWith('Abu Dhabi');
                  return (
                    <div className={`wf-dest ${isAD ? 'wf-dest-ad' : ''}`} key={d.name}>
                      <span>{d.name}</span>
                      <div className="wf-dest-track">
                        <div
                          className="wf-dest-fill"
                          style={{ width: `${Math.min(100, d.probability * 2.6)}%`, background: isAD ? '#37b26b' : 'rgba(255,255,255,0.24)' }}
                        />
                      </div>
                      <span>{d.probability}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {p.policyEvents.length > 0 && (
            <div className="wf-block">
              <div className="wf-block-hd">Policy Signals · classified</div>
              <div className="wf-policies">
                {p.policyEvents.slice(0, 5).map((e, i) => (
                  <div className="wf-policy" key={e.title + i}>
                    <div className="wf-policy-tags">
                      <span className="wf-ptag">{e.policyType}</span>
                      <span className="wf-psev">{e.severity}</span>
                      <span className="wf-pseg">{e.segment}</span>
                      <span className="wf-pprob">{e.passageProb}% pass</span>
                    </div>
                    <div className="wf-policy-title">{e.title}</div>
                    <div className="wf-policy-src">{e.source}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="wf-block wf-block-split">
            {p.sectorBreakdown.length > 0 && (
              <div className="wf-half">
                <div className="wf-block-hd">Domestic Wealth · sector mix</div>
                <div className="wf-sectors">
                  {p.sectorBreakdown.map((s) => (
                    <div className="wf-sector" key={s.sector}>
                      <span>{s.sector}</span>
                      <div className="wf-sector-track">
                        <div className="wf-sector-fill" style={{ width: `${s.pct}%` }} />
                      </div>
                      <span>{s.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="wf-half">
              <div className="wf-block-hd">Abu Dhabi Exposure</div>
              <div className="wf-exp">
                <div className="wf-exp-row">
                  <span className="wf-exp-k">Outbound</span>
                  {p.exposure.outbound}
                </div>
                <div className="wf-exp-row">
                  <span className="wf-exp-k">Inbound</span>
                  {p.exposure.inbound}
                </div>
                <div className="wf-exp-funds">
                  {p.exposure.funds.map((f) => (
                    <span className="wf-fund" key={f}>
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
