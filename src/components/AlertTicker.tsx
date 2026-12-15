// Live alert strip (spec §2.4 / §5.2). Shows the active WFVI alerts pushed from
// the server via SSE. Clicking an alert focuses its country on the globe;
// the LIVE ALERTS label opens the Intelligence dashboard.
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useWorld } from '../state/WorldContext';
import { useLang, type StringKey } from '../i18n';

const ALERT_COLOR: Record<string, string> = {
  Critical: '#ff2d55',
  High: '#ff5a3c',
  Medium: '#f2a33c',
};

export function AlertTicker() {
  const { alerts } = useData();
  const { openIntel, selectCountry } = useApp();
  const { t, cname } = useLang();
  const { index } = useWorld();
  if (alerts.length === 0) return null;
  // Alerts carry the English country name; show it in the active language.
  const nameOf = (n: string) => cname(index.find((c) => c.name === n), n);

  return (
    <div className="alertticker">
      <button className="at-label" onClick={openIntel} title={t('top.liveAlertsOpen')}>
        {t('top.liveAlerts')}
      </button>
      <div className="at-scroll">
        <div className="at-track">
          {/* The list runs twice for a seamless loop; the copy is hidden from assistive tech and the tab order. */}
          {[...alerts, ...alerts].map((a, i) => (
            <button
              className="at-item"
              key={a.id + i}
              onClick={() => selectCountry(a.country)}
              title={t('al.focus', { name: nameOf(a.country) })}
              aria-hidden={i >= alerts.length || undefined}
              tabIndex={i >= alerts.length ? -1 : undefined}
            >
              <span className="at-dot" style={{ background: ALERT_COLOR[a.level] }} />
              <strong>{nameOf(a.country)}</strong>
              <span className="at-lvl" style={{ color: ALERT_COLOR[a.level] }}>
                {t(`al.${a.level}` as StringKey)}
              </span>
              WFVI {a.wfvi}
              {a.delta > 0 && <span className="at-delta">▲{a.delta}</span>}
              {a.velocity && <span className="at-velo">⚡</span>}
              <span className="at-just">{a.justification}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
