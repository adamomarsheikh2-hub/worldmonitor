// Toggle live layers on the globe, with counts, a legend and a short source note.
import { useState } from 'react';
import { useLayers } from '../state/LayersContext';
import { useLang, type StringKey } from '../i18n';
import { LAYER_COLORS, SHIP_COLORS, SHIP_LEGEND, type LayerKey } from '../services/layers';
import { riskColor } from '../lib/overlay';
import { PLANE_MODEL_DEFS, SHIP_MODEL_DEFS, polysToSvg, type ModelDef, type PlaneKind } from '../lib/models';
import { SourceLink } from './SourceLink';

const ORDER: LayerKey[] = ['chokepoints', 'aircraft', 'ships', 'cyber'];

/**
 * The globe's ship / aircraft model as a small SVG (same polygons and shades
 * as the map): aircraft point up in 14 × 14, ships point right in 20 × 10 so
 * the slim hulls stay legible.
 */
function ModelIcon({ model, color, title, ship = false }: { model: ModelDef; color: string; title?: string; ship?: boolean }) {
  const W = ship ? 20 : 14;
  const H = ship ? 10 : 14;
  const sc = (H / 2) * 0.86;
  return (
    <svg className="lg-ico" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      {model.rotor && <circle cx={W / 2} cy={H / 2 + model.rotor[0] * sc} r={model.rotor[1] * sc} fill="rgba(255,214,102,0.16)" stroke="rgba(255,214,102,0.75)" strokeWidth="0.6" />}
      <path d={polysToSvg(model.body, W, H, ship)} fill={color} stroke="rgba(5,10,20,0.85)" strokeWidth="1.4" strokeLinejoin="round" paintOrder="stroke" />
      {model.deck && <path d={polysToSvg(model.deck, W, H, ship)} fill="rgba(255,255,255,0.22)" />}
      {model.detail && <path d={polysToSvg(model.detail, W, H, ship)} fill="rgba(5,10,20,0.5)" />}
    </svg>
  );
}
const PLANE_LEGEND: PlaneKind[] = ['large', 'prop', 'fast', 'heli'];
const LS_OPEN = 'wmLayersOpen';

export function LayersPanel() {
  const { on, toggle, data } = useLayers();
  const { t, ago, lang } = useLang();
  const zones = data.ships?.zones ?? [];
  // Collapsed until the user opens it; the choice is remembered. Phones always
  // start collapsed, where it would cover the globe.
  const [open, setOpen] = useState(() => {
    try {
      if (window.matchMedia('(max-width: 560px)').matches) return false;
      return localStorage.getItem(LS_OPEN) === '1';
    } catch {
      return false;
    }
  });
  const toggleOpen = () =>
    setOpen((o) => {
      try {
        localStorage.setItem(LS_OPEN, o ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !o;
    });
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
      <button className="lyr-hd" onClick={toggleOpen} aria-expanded={open} aria-controls="layers-list">
        <span>{t('layers.title')}</span>
        {active > 0 && <span className="lyr-n">{active}</span>}
        <span className="lyr-caret">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="lyr-list" id="layers-list">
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
          {(on.ships || on.aircraft) && (
            <div className="lg" aria-label={t('lg.title')}>
              {on.ships &&
                SHIP_LEGEND.map((k) => (
                  <span className="lg-item" key={k}>
                    <ModelIcon model={SHIP_MODEL_DEFS[k]} color={SHIP_COLORS[k]} ship />
                    {t(k === 'other' ? 'lg.shipOther' : (`ship.${k}` as StringKey))}
                  </span>
                ))}
              {on.aircraft && (
                <span className="lg-item">
                  {PLANE_LEGEND.map((pk) => (
                    <ModelIcon key={pk} model={PLANE_MODEL_DEFS[pk]} color={LAYER_COLORS.aircraft} title={t(`lg.plane.${pk}` as StringKey)} />
                  ))}
                  {t('layer.aircraft')}
                </span>
              )}
              <span className="lg-item">
                <svg className="lg-ico" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <circle cx="7" cy="7" r="2.6" fill="#b8c0cc" stroke="rgba(5,10,20,0.75)" strokeWidth="0.8" />
                </svg>
                {t('lg.noHeading')}
              </span>
            </div>
          )}
          {on.ships && zones.length > 0 && (
            <div className="lyr-note">
              {t('lg.zones')}
              <ul className="lg-zones">
                {zones
                  .filter((z) => z.active)
                  .map((z) => (
                    <li key={z.id}>
                      <span className="lyr-dot" style={{ background: riskColor(z.risk) }} title={z.risk == null ? '' : `${t('ld.risk')} ${z.risk}`} />
                      <span className="lg-zname">{lang === 'de' ? z.nameDe : z.name}</span>
                      <span className="lyr-count">{z.ships}</span>
                    </li>
                  ))}
              </ul>
              {zones.some((z) => !z.active) && (
                <div>
                  {t('lg.zonesIdle')}{' '}
                  {zones
                    .filter((z) => !z.active)
                    .map((z) => `${lang === 'de' ? z.nameDe : z.name}${z.risk == null ? '' : ` (${z.risk})`}`)
                    .join(', ')}
                </div>
              )}
              <div>{t('lg.worldwide')}</div>
            </div>
          )}
          {on.ships && !!data.ships?.counts?.inPort && <div className="lyr-note">{t('lg.inPort', { n: data.ships.counts.inPort })}</div>}
          {on.ships && data.ships && !data.ships.global && <div className="lyr-note">{t('layers.shipsBaltic')}</div>}
          {on.ships && <div className="lyr-note">{t('layer.ships.src')}</div>}
          {/* adsb.fi's terms ask for a credit with a link to its home page. */}
          {on.aircraft && (
            <div className="lyr-note">
              {t('layers.flightsCredit')}{' '}
              <SourceLink to={{ url: 'https://adsb.fi', title: 'adsb.fi', source: 'adsb.fi', kind: 'page' }}>adsb.fi</SourceLink>
              {', '}
              <SourceLink to={{ url: 'https://adsb.lol', title: 'adsb.lol', source: 'adsb.lol', kind: 'page' }}>adsb.lol</SourceLink>
            </div>
          )}
          {/* Any other layer switched on with nothing to show says so. */}
          {ORDER.filter((k) => on[k] && String(count(k)) === '0').map((k) => (
            <div className="lyr-note" key={`empty-${k}`}>
              {t(`layer.${k}` as StringKey)}: {t('layers.empty')}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
