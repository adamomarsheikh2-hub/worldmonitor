// Card for the live-layer item the user clicked on the globe, plus the short
// hover label used by the globe.
import { useApp } from '../state/AppContext';
import { ESC_LAYER, useEscape } from '../lib/useEscape';
import { useLayers, type Picked } from '../state/LayersContext';
import { useWorld } from '../state/WorldContext';
import { useLang, type StringKey } from '../i18n';
import { LAYER_COLORS, SHIP_COLORS, type LayerData } from '../services/layers';
import { THREAT_COLORS } from '../services/world';
import { riskLevel } from '../lib/overlay';
import { Flag } from './Flag';

const ft = (m: number | null) => (m == null ? '—' : `${Math.round(m).toLocaleString()} ft`);

// eslint-disable-next-line react-refresh/only-export-components
export function overlayLabel(p: Picked, data: Partial<LayerData>, lang: string): string {
  switch (p.layer) {
    case 'aircraft': {
      const a = data.aircraft?.items[p.index];
      return a ? `✈ ${a[6] || a[8] || a[0]} · ${a[7] || '?'}${a[4] != null ? ` · ${ft(a[4])}` : ''}` : '';
    }
    case 'flights': {
      const f = data.flights?.items[p.index];
      return f ? `✈ ${f[4] || '—'} · ${f[5]}` : '';
    }
    case 'ships': {
      const s = data.ships?.items[p.index];
      return s ? `⛴ ${s[5] || s[0]} · ${s[4]} kn` : '';
    }
    case 'chokepoints': {
      const c = data.chokepoints?.items[p.index];
      return c ? `◆ ${lang === 'de' ? c.nameDe : c.name}` : '';
    }
    case 'cyber': {
      const c = data.cyber?.items[p.index];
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

  if (picked.layer === 'aircraft') {
    const a = data.aircraft?.items[picked.index];
    if (!a) return null;
    title = a[6] || a[8] || a[0].toUpperCase();
    body = (
      <>
        <Row k={t('ld.type')} v={a[7] || '—'} />
        <Row k={t('ld.reg')} v={a[8] || '—'} />
        <Row k={t('ld.alt')} v={a[4] == null ? t('ld.ground') : ft(a[4])} />
        <Row k={t('ld.speed')} v={a[5] == null ? '—' : `${a[5]} kt`} />
        <Row k={t('ld.heading')} v={`${a[3]}°`} />
        <a className="ld-link" href={`https://globe.adsb.lol/?icao=${a[0]}`} target="_blank" rel="noreferrer">
          {t('ld.track')} ↗
        </a>
        <p className="ld-note">{t('ld.aircraftNote')}</p>
      </>
    );
  } else if (picked.layer === 'flights') {
    const f = data.flights?.items[picked.index];
    if (!f) return null;
    title = f[4] || '—';
    body = (
      <>
        <Row k={t('ld.origin')} v={f[5] || '—'} />
        <Row k={t('ld.alt')} v={f[3] == null ? '—' : ft(f[3] * 3.281)} />
        <Row k={t('ld.heading')} v={`${f[2]}°`} />
        {data.flights?.updatedAt && <Row k={t('ld.asOf')} v={ago(data.flights.updatedAt)} />}
      </>
    );
  } else if (picked.layer === 'ships') {
    const s = data.ships?.items[picked.index];
    if (!s) return null;
    title = s[5] || `MMSI ${s[0]}`;
    color = SHIP_COLORS[s[6]];
    body = (
      <>
        <Row k={t('ld.kind')} v={t(`ship.${s[6]}` as StringKey)} />
        <Row k={t('ld.speed')} v={`${s[4]} kn`} />
        <Row k={t('ld.heading')} v={`${s[3]}°`} />
        <Row k={t('ld.dest')} v={s[7] || '—'} />
        <Row k="MMSI" v={s[0]} />
        <a className="ld-link" href={`https://www.marinetraffic.com/en/ais/details/ships/mmsi:${s[0]}`} target="_blank" rel="noreferrer">
          MarineTraffic ↗
        </a>
      </>
    );
  } else if (picked.layer === 'chokepoints') {
    const c = data.chokepoints?.items[picked.index];
    if (!c) return null;
    title = lang === 'de' ? c.nameDe : c.name;
    color = THREAT_COLORS[riskLevel(c.risk)];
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
    const c = data.cyber?.items[picked.index];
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

  return (
    <div className="ld glass" role="dialog">
      <div className="ld-hd">
        <span className="ld-dot" style={{ background: color }} />
        <div>
          <div className="ld-kicker">{kicker}</div>
          <div className="ld-title">{title}</div>
        </div>
        <button className="ld-x" onClick={() => pick(null)} aria-label="Close">
          ×
        </button>
      </div>
      {body}
    </div>
  );
}
