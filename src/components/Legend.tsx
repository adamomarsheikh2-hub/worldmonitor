import { useLang, type StringKey } from '../i18n';
import { useApp } from '../state/AppContext';
import { THREAT_COLORS, type ThreatLevel } from '../services/world';

const LEVELS: ThreatLevel[] = ['Severe', 'High', 'Elevated', 'Guarded', 'Stable'];

export function Legend() {
  const { t } = useLang();
  const { mode } = useApp();
  if (mode === 'markets') return null; // World mode only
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
