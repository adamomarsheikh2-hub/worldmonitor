import { useLang, type StringKey } from '../i18n';
import { useApp } from '../state/AppContext';
import { THREAT_COLORS, type ThreatLevel } from '../services/world';
import { changeColor } from '../services/markets';

const LEVELS: ThreatLevel[] = ['Severe', 'High', 'Elevated', 'Guarded', 'Stable'];
const MOVES: [number, string][] = [
  [2.5, '≥ +2%'],
  [0.5, '+0.25% … +1%'],
  [0, '± 0.25%'],
  [-0.5, '−0.25% … −1%'],
  [-2.5, '≤ −2%'],
];

export function Legend() {
  const { t } = useLang();
  const { mode } = useApp();
  if (mode === 'markets') {
    return (
      <div className="legend glass">
        <div className="legt">{t('mk.legend')}</div>
        {MOVES.map(([v, label]) => (
          <div className="legrow" key={label}>
            <span className="legd" style={{ background: changeColor(v) }} />
            <span className="legl">{label}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="legend glass">
      <div className="legt">{t('legend.title')}</div>
      {LEVELS.map((lvl) => (
        <div className="legrow" key={lvl}>
          <span className="legd" style={{ background: THREAT_COLORS[lvl] }} />
          <span className="legl">{t(`lvl.${lvl}` as StringKey)}</span>
          <span className="legdesc">{t(`legend.${lvl}` as StringKey)}</span>
        </div>
      ))}
    </div>
  );
}
