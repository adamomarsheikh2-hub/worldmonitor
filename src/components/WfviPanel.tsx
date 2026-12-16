// Country-profile intelligence panel (spec §7.1): WFVI gauge + alert banner,
// sub-score breakdown, classified
// policy events, wealth-concentration figures, sector mix.
// Injected into the country dossier; renders only when backend WFVI is present.
import { useData } from '../state/DataContext';
import { useLang } from '../i18n';
import { useTerm, useWfviText } from '../lib/terms';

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
  const T = useTerm();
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
        {T(level)}
      </span>
    </div>
  );
}

function SubBar({ label, weight, value, color }: { label: string; weight: string; value: number; color: string }) {
  const T = useTerm();
  const { lang } = useLang();
  return (
    <div className="wf-sub">
      <div className="wf-sub-top">
        <span>
          {T(label)} <em>{lang === 'de' ? weight.replace('%', ' %') : weight}</em>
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
  const T = useTerm();
  const why = useWfviText();
  if (!w) return null;

  return (
    <div className="wfpanel">
      <div className="wf-hdr">
        <span className="wf-hdr-k">{T('Wealth Flight Vulnerability Index')}</span>
      </div>

      <div className="wf-main">
        <Gauge value={w.wfvi} level={w.alertLevel} />

        <div className="wf-center">
          <div className="wf-just">
            {why(w.justification, w.country)}
            {w.delta !== 0 && (
              <span className={w.delta > 0 ? 'wf-up' : 'wf-down'}>
                {' '}
                {w.delta > 0 ? '▲' : '▼'}
                {Math.abs(w.delta)} {T('vs last cycle')}
              </span>
            )}
            {w.velocityTriggered && <span className="wf-velo"> ⚡ {T('velocity trigger')}</span>}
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
            {/* UHNWI / HNWI / net-flow counts are not shown: they were hand-typed,
                unsourced and disagree with published Henley 2025 figures. */}
            <div className="wf-wealth-row">
              <span>{T('Structures')}</span>
              <strong>{p.wealth.structures.map(T).join(', ')}</strong>
            </div>
            {p.registry && (
              <div className="wf-wealth-row">
                <span>{T('Registry watched')}</span>
                <strong>{p.registry}</strong>
              </div>
            )}
          </div>
        )}
      </div>

      {p && (
        <div className="wf-lower">
          {p.policyEvents.length > 0 && (
            <div className="wf-block">
              <div className="wf-block-hd">{T('Policy Signals · classified')}</div>
              <div className="wf-policies">
                {p.policyEvents.slice(0, 5).map((e, i) => (
                  <div className="wf-policy" key={e.title + i}>
                    <div className="wf-policy-tags">
                      <span className="wf-ptag">{T(e.policyType)}</span>
                      <span className="wf-psev">{T(e.severity)}</span>
                      {e.segment && <span className="wf-pseg">{T(e.segment)}</span>}
                      {e.passageProb != null && <span className="wf-pprob">{e.passageProb} % {T('pass')}</span>}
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
                <div className="wf-block-hd">{T('Domestic Wealth · sector mix')}</div>
                <div className="wf-sectors">
                  {p.sectorBreakdown.map((s) => (
                    <div className="wf-sector" key={s.sector}>
                      <span>{T(s.sector)}</span>
                      <div className="wf-sector-track">
                        <div className="wf-sector-fill" style={{ width: `${s.pct}%` }} />
                      </div>
                      <span>{s.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
