// Right rail in Markets mode: stock lookup, live snapshot, today's biggest
// index moves by country, and market news.
import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useWorld } from '../state/WorldContext';
import { useMarkets } from '../state/MarketsContext';
import { useLang, type StringKey } from '../i18n';
import { changeColor, fmtPct, fmtPrice, upDown } from '../services/markets';
import { Sparkline } from './PriceChart';
import { Flag } from './Flag';
import { MarketSearch } from './MarketSearch';
import { useCountryName, useTerm } from '../lib/terms';

export function MarketsRail() {
  const { openStock, openPanel, openNews } = useApp();
  const { news } = useData();
  const { byIso3 } = useWorld();
  const snap = useMarkets();
  const { t, cname, ago } = useLang();
  const term = useTerm();
  const country = useCountryName();

  const movers = useMemo(
    () =>
      Object.entries(snap.countries)
        .filter(([, b]) => b.changePct != null && !b.stale)
        .sort((a, b) => Math.abs(b[1].changePct!) - Math.abs(a[1].changePct!))
        .slice(0, 10),
    [snap.countries],
  );

  return (
    <aside className="rail glass">
      <div className="railscroll">
        <div className="rsec">
          <div className="rhd">
            <div className="rhl">{t('mk.lookup')}</div>
          </div>
          <MarketSearch />
        </div>

        {snap.groups.map((g) => (
          <div className="rsec" key={g.key}>
            <div className="rhd">
              <div className="rhl">{t(`mk.${g.key}` as StringKey)}</div>
              {g.key === 'indices' && snap.updatedAt && <div className="rhc">{ago(snap.updatedAt)}</div>}
            </div>
            {g.items.map((i) => (
              <button type="button" className="mkrow" key={i.symbol} title={i.symbol} onClick={() => openStock(i.symbol)}>
                <span className="mkrow-n">{term(i.name)}</span>
                <Sparkline values={i.spark} />
                <span className="mkrow-p">{fmtPrice(i.price, '', i.digits ?? undefined)}</span>
                <span className={`chg ${upDown(i.changePct)}`}>{fmtPct(i.changePct)}</span>
              </button>
            ))}
          </div>
        ))}

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">{t('mk.movers')}</div>
          </div>
          {movers.map(([iso3, b]) => (
            <div key={iso3} className="hotrow" onClick={() => openPanel(iso3)}>
              <span className="hotflag">
                <Flag iso3={iso3} size={12} />
              </span>
              <span className="oppn">{cname(byIso3[iso3], iso3)}</span>
              <span className="hotlvl">{b.name}</span>
              <span className="hotv" style={{ background: changeColor(b.changePct) }}>
                {fmtPct(b.changePct)}
              </span>
            </div>
          ))}
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">{t('mk.news')}</div>
            <div className="rhc">{news.length}</div>
          </div>
          {news.slice(0, 25).map((n) => (
            <div key={n.id} className="sigcard" onClick={() => openNews(n.id)}>
              <div className="sigtop">
                <span className="sigcc">{country(n.country)}</span>
                <span className="sigcat" style={{ color: 'var(--navy)' }}>
                  {term(n.category)}
                </span>
                <span className="sigtime">{n.publishedMs ? ago(n.publishedMs) : n.time}</span>
              </div>
              <div className="sighead">{n.headline}</div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

/** Scrolling strip of the snapshot along the bottom of the globe in Markets mode. */
export function TickerStrip() {
  const snap = useMarkets();
  const term = useTerm();
  const items = snap.groups.flatMap((g) => g.items);
  if (!items.length) return null;
  const row = items.map((i) => (
    <span className="tk-item" key={i.symbol}>
      <span className="tk-n">{term(i.name)}</span>
      <span>{fmtPrice(i.price, '', i.digits ?? undefined)}</span>
      <span className={`chg ${upDown(i.changePct)}`}>{fmtPct(i.changePct)}</span>
    </span>
  ));
  return (
    <div className="ticker" aria-hidden>
      <div className="ticker-track">
        {row}
        {row}
      </div>
    </div>
  );
}
