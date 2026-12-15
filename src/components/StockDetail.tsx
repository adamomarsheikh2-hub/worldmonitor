// Stock detail: TradingView chart, key stats, an AI note on what's moving it
// (not advice), and company news.
import { useEffect, useRef, useState } from 'react';
import { ESC_LAYER, useDialogFocus, useEscape } from '../lib/useEscape';
import { useApp } from '../state/AppContext';
import { useLang } from '../i18n';
import {
  fmtPct,
  fmtPrice,
  getStock,
  getStockNote,
  upDown,
  type StockDetail as Detail,
  type StockNote,
} from '../services/markets';
import { TradingViewChart } from './TradingViewChart';
import { AreaChart } from './PriceChart';

export function StockDetail() {
  const { stock, closeStock, theme } = useApp();
  const { t, lang, ago } = useLang();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState(false);
  const [note, setNote] = useState<StockNote | null | 'loading' | 'off'>('loading');

  useEffect(() => {
    if (!stock) return;
    setD(null);
    setErr(false);
    setNote('loading');
    let alive = true;
    getStock(stock)
      .then((r) => alive && setD(r))
      .catch(() => alive && setErr(true));
    getStockNote(stock, lang)
      .then((r) => alive && setNote(r.ai ? r.note : 'off'))
      .catch(() => alive && setNote(null));
    return () => {
      alive = false;
    };
  }, [stock, lang]);

  useEscape(!!stock, ESC_LAYER.stock, closeStock);
  const dlg = useRef<HTMLDivElement>(null);
  useDialogFocus(!!stock, dlg);

  if (!stock) return null;
  const fmt = (v: number | null | undefined) => fmtPrice(v, d?.currency, d?.digits ?? undefined);

  return (
    <div className="sd-overlay" onClick={closeStock}>
      <div
        className="sd glass"
        ref={dlg}
        role="dialog"
        aria-modal="true"
        aria-label={d?.name ?? stock}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="cp-close" onClick={closeStock} aria-label={t('ui.close')}>
          ×
        </button>
        {err && <div className="cp-empty">{t('mk.notFound')}</div>}
        {!d && !err && <div className="cp-empty">{t('mk.loading')}</div>}
        {d && (
          <>
            <div className="sd-head">
              <div>
                <div className="cp-kicker">
                  {d.symbol} · {d.exchange}
                </div>
                <div className="sd-name">{d.name}</div>
              </div>
              <div className="sd-price">
                <strong>{fmt(d.price)}</strong>
                <span className={`chg ${upDown(d.changePct)}`}>
                  {d.change != null ? `${d.change > 0 ? '+' : ''}${fmtPrice(d.change, '', 2)}` : ''} ({fmtPct(d.changePct)})
                </span>
                <span className="sd-time">
                  {d.stale ? `${t('mk.stale')} · ` : ''}
                  {d.time ? ago(d.time) : ''}
                </span>
              </div>
            </div>

            <div className="sd-body">
              <div className="sd-main">
                {d.tv ? (
                  <TradingViewChart symbol={d.tv} lang={lang} theme={theme === 'navy' ? 'dark' : 'light'} />
                ) : (
                  <>
                    <div className="cp-note">{t('mk.ownChart')}</div>
                    <AreaChart closes={d.closes} times={d.times} height={220} format={(v) => fmt(v)} lang={lang} />
                  </>
                )}
                <div className="sd-stats">
                  <div>
                    <span>{t('mk.dayRange')}</span>
                    {fmt(d.dayLow)} – {fmt(d.dayHigh)}
                  </div>
                  <div>
                    <span>{t('mk.range52')}</span>
                    {fmt(d.low52)} – {fmt(d.high52)}
                  </div>
                  <div>
                    <span>{t('mk.volume')}</span>
                    {d.volume != null ? d.volume.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB') : '—'}
                  </div>
                  <div>
                    <span>{t('mk.currency')}</span>
                    {d.currency}
                  </div>
                </div>
              </div>

              <aside className="sd-side">
                <div className="cp-sechd">{t('mk.aiNote')}</div>
                {note === 'loading' && (
                  <>
                    <div className="brief-empty">{t('brief.generating')}</div>
                    {[80, 95, 70].map((w, i) => (
                      <div className="cp-skel" key={i} style={{ width: `${w}%` }} />
                    ))}
                  </>
                )}
                {note === 'off' && <div className="brief-empty">{t('brief.noAi')}</div>}
                {note === null && <div className="brief-empty">{t('brief.failed')}</div>}
                {note && typeof note === 'object' && (
                  <div className="brief">
                    <p className="brief-sum">{note.summary}</p>
                    {note.drivers.length > 0 && (
                      <div className="brief-sec">
                        <div className="brief-sec-t">{t('mk.drivers')}</div>
                        <ul>
                          {note.drivers.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {note.risks.length > 0 && (
                      <div className="brief-sec">
                        <div className="brief-sec-t">{t('mk.risks')}</div>
                        <ul>
                          {note.risks.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="brief-foot">
                      <span>{t('mk.notAdvice')}</span>
                    </div>
                  </div>
                )}

                <div className="cp-sechd" style={{ marginTop: 16 }}>
                  {t('mk.companyNews')}
                </div>
                {d.news.length === 0 && <div className="brief-empty">{t('mk.noNews')}</div>}
                <div className="cp-news">
                  {d.news.map((n) => (
                    <a className="cp-nitem" key={n.url || n.title} href={n.url} target="_blank" rel="noreferrer">
                      <span className="cp-nmeta">
                        {n.source} · {ago(n.publishedMs)}
                      </span>
                      <span className="cp-ntitle">{n.title}</span>
                    </a>
                  ))}
                </div>
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
