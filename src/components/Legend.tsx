import { THREAT_COLORS, type ThreatLevel } from '../services/world';

const ROWS: [ThreatLevel, string][] = [
  ['Severe', 'Active war / mass violence'],
  ['High', 'Serious conflict or unrest'],
  ['Elevated', 'Notable instability'],
  ['Guarded', 'Some tension in coverage'],
  ['Stable', 'Calm'],
];

export function Legend() {
  return (
    <div className="legend glass">
      <div className="legt">Threat level · from live news</div>
      {ROWS.map(([lvl, desc]) => (
        <div className="legrow" key={lvl}>
          <span className="legd" style={{ background: THREAT_COLORS[lvl] }} />
          <span className="legl">{lvl}</span>
          <span className="legdesc">{desc}</span>
        </div>
      ))}
    </div>
  );
}
