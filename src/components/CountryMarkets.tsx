// Country panel "Markets" tab: benchmark index with a 1-year chart, and the
// largest listed companies (tap one for the stock detail view).
import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import { useLang } from '../i18n';
import { fmtPct, fmtPrice, getCountryMarkets, upDown, type CountryMarkets as Data } from '../services/markets';
import { AreaChart, Sparkline } from './PriceChart';

const cache = new Map<string, { at: number; d: Data }>();

export function CountryMarkets({ iso3 }: { iso3: string }) {
  const { openStock } = useApp();
  const { t, lang } = useLang();
  const [d, setD] = useState<Data | null>(() => cache.get(iso3)?.d ?? null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    const hit = cache.get(iso3);
    if (hit && Date.now() - hit.at < 3 * 60 * 1000) {
      setD(hit.d);
      return;
    }
    setD(null);
    setErr(false);
    let alive = true;
    getCountryMarkets(iso3)
      .then((r) => {
        cache.set(iso3, { at: Date.now(), d: r });
        if (alive) setD(r);
      })
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [iso3]);

  if (err) return <div className="cp-empty">{t('cp.loadFail')}</div>;
  if (!d) {
    return (
      <div className="cp-sec">
        {[70, 90, 60, 85].map((w, i) => (
          <div className="cp-skel" key={i} style={{ width: `${w}%` }} />
        ))}
      </div>
    );
  }
  if (!d.index && d.companies.length === 0) return <div className="cp-empty">{t('mk.noMarket')}</div>;

  const ix = d.index;
  return (
    <>
      {ix && (
        <div className="cp-sec">
          <div className="cp-sechd">
            {t('mk.index')} · {ix.name}
          </div>
          <div className="mk-ix">
            <strong>{fmtPrice(ix.price)}</strong>
            <span className={`chg ${upDown(ix.changePct)}`}>{fmtPct(ix.changePct)}</span>
            {ix.stale && (
              <span className="cp-faint">
                {t('mk.asOf', { d: new Date(ix.time).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB') })}
              </span>
            )}
          </div>
          <AreaChart closes={ix.closes} times={ix.times} height={130} format={(v) => fmtPrice(v)} lang={lang} />
          <div className="cp-row">
            <span className="cp-k">{t('mk.range52')}</span>
            <span className="cp-v">
              {fmtPrice(ix.low52)} – {fmtPrice(ix.high52)}
            </span>
          </div>
        </div>
      )}

      <div className="cp-sec">
        <div className="cp-sechd">{t('mk.companies')}</div>
        {d.companies.length === 0 ? (
          <div className="cp-note">{t('mk.noCompanies')}</div>
        ) : (
          <>
            <p className="cp-note">{t('mk.companiesNote')}</p>
            <div className="mk-cos">
              {d.companies.map((c, i) => (
                <button className="mk-co" key={c.symbol} onClick={() => openStock(c.symbol)}>
                  <span className="mk-co-r">{String(i + 1).padStart(2, '0')}</span>
                  <span className="mk-co-n">
                    {c.name}
                    <span>{c.symbol}</span>
                  </span>
                  <Sparkline values={c.spark} width={48} height={18} />
                  <span className="mk-co-p">
                    {fmtPrice(c.price, c.currency)}
                    <span className={`chg ${upDown(c.changePct)}`}>{fmtPct(c.changePct)}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
