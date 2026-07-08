// Live alert strip (spec §2.4 / §5.2). Shows the active WFVI alerts pushed from
// the server via SSE; clicking one opens the Intelligence dashboard.
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';

const ALERT_COLOR: Record<string, string> = {
  Critical: '#ff2d55',
  High: '#ff5a3c',
  Medium: '#f2a33c',
};

export function AlertTicker() {
  const { alerts } = useData();
  const { openIntel } = useApp();
  if (alerts.length === 0) return null;

  return (
    <button className="alertticker" onClick={openIntel} title="Open the Intelligence dashboard">
      <span className="at-label">
        <span className="at-pulse" />
        LIVE ALERTS
      </span>
      <div className="at-scroll">
        <div className="at-track">
          {[...alerts, ...alerts].map((a, i) => (
            <span className="at-item" key={a.id + i}>
              <span className="at-dot" style={{ background: ALERT_COLOR[a.level] }} />
              <strong>{a.country}</strong>
              <span className="at-lvl" style={{ color: ALERT_COLOR[a.level] }}>
                {a.level}
              </span>
              WFVI {a.wfvi}
              {a.delta > 0 && <span className="at-delta">▲{a.delta}</span>}
              {a.velocity && <span className="at-velo">⚡</span>}
              <span className="at-just">{a.justification}</span>
            </span>
          ))}
        </div>
      </div>
    </button>
  );
}
