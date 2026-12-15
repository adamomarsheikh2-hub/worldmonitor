// Card for the live-layer item the user clicked on the globe, plus the short
// hover label used by the globe.
import { useApp } from '../state/AppContext';
import { ESC_LAYER, useEscape } from '../lib/useEscape';
import { useLayers, type Picked } from '../state/LayersContext';
import { useWorld } from '../state/WorldContext';
import { translate, useLang, type Lang, type StringKey } from '../i18n';
import { LAYER_COLORS, SHIP_COLORS, type LayerData } from '../services/layers';
import { findPicked, riskColor, riskLevel } from '../lib/overlay';
import { Flag } from './Flag';

const ft = (m: number | null, lang: string) =>
  m == null ? '—' : `${Math.round(m).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB')} ft`;
/** Altitude, with the on-ground text for 0 (ADS-B reports parked / taxiing aircraft at 0). */
const alt = (m: number | null, lang: string) => (m === 0 ? translate(lang as Lang, 'ld.ground') : ft(m, lang));

// eslint-disable-next-line react-refresh/only-export-components
export function overlayLabel(p: Picked, data: Partial<LayerData>, lang: string): string {
  switch (p.layer) {
    case 'aircraft': {
      const a = findPicked(p, data);
      return a ? `✈ ${a[6] || a[8] || a[0]} · ${a[7] || '?'}${a[4] != null ? ` · ${alt(a[4], lang)}` : ''}` : '';
    }
    case 'flights': {
      const f = findPicked(p, data);
      return f ? `✈ ${f[4] || '—'} · ${f[5]}` : '';
    }
    case 'ships': {
      const s = findPicked(p, data);
      return s ? `⛴ ${s[5] || s[0]}${s[4] == null ? '' : ` · ${s[4]} kn`}` : '';
    }
    case 'chokepoints': {
      const c = findPicked(p, data);
      return c ? `◆ ${lang === 'de' ? c.nameDe : c.name}` : '';
    }
    case 'cyber': {
      const c = findPicked(p, data);
      return c ? `⚠ ${c.iso3} · ${c.count}` : '';
    }
  }
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="ld-row">
      <span>{k}</span>
      <strong>{v}</strong>
    </div>
  );
}

export function LayerDetail() {
  const { picked, pick, data } = useLayers();
  const { openPanel } = useApp();
  const { byIso3 } = useWorld();
  const { t, lang, cname, ago } = useLang();
  useEscape(!!picked, ESC_LAYER.layer, () => pick(null));
  if (!picked) return null;

  let body: React.ReactNode = null;
  let color = LAYER_COLORS[picked.layer];
  let title = '';
  let kicker = t(`layer.${picked.layer}` as StringKey);

  const card = (title: string, color: string, body: React.ReactNode) => (
    <div className="ld glass" role="dialog" aria-label={title}>
      <div className="ld-hd">
        <span className="ld-dot" style={{ background: color }} />
        <div>
          <div className="ld-kicker">{kicker}</div>
          <div className="ld-title">{title}</div>
        </div>
        <button className="ld-x" onClick={() => pick(null)} aria-label={t('ui.close')}>
          ×
        </button>
      </div>
      {body}
    </div>
  );
  // The tracked aircraft, flight or ship is no longer in the latest feed (landed,
  // out of range or transponder off): say so instead of silently closing or
  // showing whichever row now sits at its old position.
  const lost = (name: string) => card(name, '#7d8696', <p className="ld-note">{t('ld.lost')}</p>);

  if (picked.layer === 'aircraft') {
    const a = findPicked(picked, data);
    if (!a) return lost(picked.id.toUpperCase());
    title = a[6] || a[8] || a[0].toUpperCase();
    body = (
      <>
        <Row k={t('ld.type')} v={a[7] || '—'} />
        <Row k={t('ld.reg')} v={a[8] || '—'} />
        <Row k={t('ld.alt')} v={alt(a[4], lang)} />
        <Row k={t('ld.speed')} v={a[5] == null ? '—' : `${a[5]} kt`} />
        <Row k={t('ld.heading')} v={a[3] == null ? '—' : `${a[3]}°`} />
        <a className="ld-link" href={`https://globe.adsb.lol/?icao=${a[0]}`} target="_blank" rel="noreferrer">
          {t('ld.track')} ↗
        </a>
        <p className="ld-note">{t('ld.aircraftNote')}</p>
      </>
    );
  } else if (picked.layer === 'flights') {
    const f = findPicked(picked, data);
    if (!f) return lost(picked.id);
    title = f[4] || '—';
    body = (
      <>
        <Row k={t('ld.origin')} v={f[5] || '—'} />
        <Row k={t('ld.alt')} v={f[3] == null ? '—' : ft(f[3] * 3.281, lang)} />
        <Row k={t('ld.heading')} v={f[2] == null ? '—' : `${f[2]}°`} />
        {data.flights?.updatedAt && <Row k={t('ld.asOf')} v={ago(data.flights.updatedAt)} />}
      </>
    );
  } else if (picked.layer === 'ships') {
    const s = findPicked(picked, data);
    if (!s) return lost(`MMSI ${picked.id}`);
    title = s[5] || `MMSI ${s[0]}`;
    color = SHIP_COLORS[s[6]];
    body = (
      <>
        <Row k={t('ld.kind')} v={t(`ship.${s[6]}` as StringKey)} />
        <Row k={t('ld.speed')} v={s[4] == null ? '—' : `${s[4]} kn`} />
        <Row k={t('ld.heading')} v={s[3] == null ? '—' : `${s[3]}°`} />
        <Row k={t('ld.dest')} v={s[7] || '—'} />
        <Row k="MMSI" v={s[0]} />
        <a className="ld-link" href={`https://www.marinetraffic.com/en/ais/details/ships/mmsi:${s[0]}`} target="_blank" rel="noreferrer">
          MarineTraffic ↗
        </a>
      </>
    );
  } else if (picked.layer === 'chokepoints') {
    const c = findPicked(picked, data);
    if (!c) return null;
    title = lang === 'de' ? c.nameDe : c.name;
    color = riskColor(c.risk);
    body = (
      <>
        <p className="ld-note">{lang === 'de' ? c.noteDe : c.note}</p>
        <Row k={t('ld.risk')} v={c.risk == null ? '—' : `${c.risk} · ${t(`lvl.${riskLevel(c.risk)}` as StringKey)}`} />
        {c.ships > 0 && <Row k={t('ld.shipsNear')} v={c.ships} />}
        <div className="ld-chips">
          {c.countries.map((iso) => (
            <button key={iso} className="cp-chip" onClick={() => openPanel(iso)}>
              <Flag iso3={iso} size={10} /> {cname(byIso3[iso], iso)}
            </button>
          ))}
        </div>
        <p className="ld-note">{t('ld.riskNote')}</p>
      </>
    );
  } else if (picked.layer === 'cyber') {
    const c = findPicked(picked, data);
    if (!c) return null;
    title = cname(byIso3[c.iso3], c.iso3);
    kicker = t('layer.cyber');
    body = (
      <>
        <Row k={t('ld.victims30')} v={c.count} />
        <Row k={t('ld.victims7')} v={c.last7} />
        <button className="cp-cta" onClick={() => openPanel(c.iso3)}>
          {t('ld.openCyber')}
        </button>
        <p className="ld-note">{t('ld.cyberNote')}</p>
      </>
    );
  }

  return card(title, color, body);
}
