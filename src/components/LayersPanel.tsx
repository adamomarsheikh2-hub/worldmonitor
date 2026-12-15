// Toggle live layers on the globe, with counts and a short source note.
import { useState } from 'react';
import { useLayers } from '../state/LayersContext';
import { useLang, type StringKey } from '../i18n';
import { LAYER_COLORS, type LayerKey } from '../services/layers';

const ORDER: LayerKey[] = ['chokepoints', 'aircraft', 'ships', 'flights', 'cyber'];

export function LayersPanel() {
  const { on, toggle, data } = useLayers();
  const { t, ago } = useLang();
  // Open on desktop; collapsed on phones, where it would cover the globe.
  const [open, setOpen] = useState(() => !window.matchMedia('(max-width: 560px)').matches);
  const active = ORDER.filter((k) => on[k]).length;

  const count = (k: LayerKey): string => {
    const d = data[k];
    if (!on[k] || !d) return '';
    return String(d.items.length);
  };
  const updated = (k: LayerKey): number | null => {
    const d = data[k] as { updatedAt?: number | null } | undefined;
    return d?.updatedAt ?? null;
  };

  return (
    <div className="lyr glass">
      <button className="lyr-hd" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>{t('layers.title')}</span>
        {active > 0 && <span className="lyr-n">{active}</span>}
        <span className="lyr-caret">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="lyr-list">
          {ORDER.map((k) => (
            <label key={k} className={`lyr-row ${on[k] ? 'on' : ''}`} title={t(`layer.${k}.src` as StringKey)}>
              <input
                type="checkbox"
                checked={on[k]}
                onChange={() => toggle(k)}
                aria-label={t(`layer.${k}` as StringKey)}
              />
              <span className="lyr-dot" style={{ background: LAYER_COLORS[k] }} />
              <span className="lyr-name">{t(`layer.${k}` as StringKey)}</span>
              <span className="lyr-count">{count(k)}</span>
              {on[k] && updated(k) && <span className="lyr-age">{ago(updated(k)!)}</span>}
            </label>
          ))}
          {on.ships && data.ships && !data.ships.global && <div className="lyr-note">{t('layers.shipsBaltic')}</div>}
          {on.ships && <div className="lyr-note">{t('layer.ships.src')}</div>}
          {on.flights && data.flights && !data.flights.items.length && (
            <div className="lyr-note">{t('layers.flightsBlocked')}</div>
          )}
          {/* Any other layer switched on with nothing to show says so. */}
          {ORDER.filter((k) => k !== 'flights' && on[k] && String(count(k)) === '0').map((k) => (
            <div className="lyr-note" key={`empty-${k}`}>
              {t(`layer.${k}` as StringKey)}: {t('layers.empty')}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
