// The country threat score, broken down: structural risk plus each part's
// points (they add up to the score, ceasefire reporting subtracts), what drove
// each part, the stories behind it, and how confident the reading is.
// Method threat-v2.
import { useLang, type StringKey } from '../i18n';
import type { Threat, ThreatBreakdown } from '../services/world';

export function ScoreBreakdown({ t }: { t: Threat & { breakdown: ThreatBreakdown } }) {
  const { t: tr, ago } = useLang();
  const b = t.breakdown;
  const live = b.channels.reduce((a, c) => a + c.points, 0);
  const pts = (n: number) => (n < 0 ? tr('sc.ptsNeg', { n: -n }) : tr('sc.pts', { n }));
  const time = new Date(b.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="sb">
      <div className="sb-sum">{tr('sc.sum', { score: t.score, b: b.baseline.points, sign: live < 0 ? '−' : '+', l: Math.abs(live) })}</div>

      <div className="sb-row">
        <span className="sb-k">{tr('sc.baseline')}</span>
        <span className="sb-bar">
          <span className="sb-fill base" style={{ width: `${b.baseline.value}%` }} />
        </span>
        <span className="sb-v">{tr('sc.pts', { n: b.baseline.points })}</span>
      </div>
      <div className="sb-detail">{b.baseline.source}</div>

      {b.channels.map((c) => (
        <div key={c.key} className={c.value == null ? 'sb-ch unknown' : 'sb-ch'}>
          <div className="sb-row">
            <span className="sb-k">
              {tr(`sc.ch.${c.key}` as StringKey)}
              <span className="sb-read"> · {tr(`sc.r.${c.reading}` as StringKey)}</span>
            </span>
            <span className="sb-bar">
              <span className={`sb-fill ch-${c.key}`} style={{ width: `${c.value ?? 0}%` }} />
            </span>
            <span className="sb-v">{c.value == null && c.points === 0 ? '—' : pts(c.points)}</span>
          </div>
          <div className="sb-detail">{c.detail}</div>
          {c.evidence.length > 0 && (
            <ul className="sb-ev">
              {c.evidence.map((e) => (
                <li key={e.title + e.ts}>
                  <span className={`sb-sev s${e.severity}`} title={`severity ${e.severity} · ${e.rule}`} />
                  {e.url ? (
                    <a href={e.url} target="_blank" rel="noopener noreferrer">
                      {e.title}
                    </a>
                  ) : (
                    e.title
                  )}
                  <span className="sb-src">
                    {' '}
                    · {e.source} · {ago(e.ts)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      <div className={`sb-conf c-${b.confidence.label.toLowerCase()}`}>
        {tr('sc.confidence', { label: b.confidence.label })}
        {b.confidence.notes.length > 0 && <span className="sb-detail"> — {b.confidence.notes.join('; ')}</span>}
      </div>
      <div className="sb-asof">{tr('sc.asof', { time, v: b.methodVersion })}</div>
    </div>
  );
}
