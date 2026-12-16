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
  getStockNews,
  getStockNote,
  upDown,
  type StockDetail as Detail,
  type StockNews,
  type StockNote,
} from '../services/markets';
import { TradingViewChart } from './TradingViewChart';
import { AreaChart } from './PriceChart';
import { SourceLink } from './SourceLink';
import { Retry } from './Retry';
import { useTerm } from '../lib/terms';

export function StockDetail() {
  const { stock, closeStock, theme } = useApp();
  const { t, lang, ago } = useLang();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState(false);
  const [news, setNews] = useState<StockNews[] | null | 'loading'>('loading');
  const [tvFailed, setTvFailed] = useState(false);
  const [noteTry, setNoteTry] = useState(0);
  const term = useTerm();
  const [note, setNote] = useState<StockNote | null | 'loading' | 'off'>('loading');

  useEffect(() => {
    if (!stock) return;
    setD(null);
    setErr(false);
    setNews('loading');
    setTvFailed(false);
    let alive = true;
    getStock(stock)
      .then((r) => alive && setD(r))
      .catch(() => alive && setErr(true));
    getStockNews(stock)
      .then((r) => alive && setNews(r.items))
      .catch(() => alive && setNews(null));
    return () => {
      alive = false;
    };
  }, [stock]);

  // The note needs a price history, so a chart-only listing (EXCHANGE:SYMBOL) gets none.
  const sym = d?.symbol;
  const noNote = !sym || sym.includes(':');
  useEffect(() => {
    if (noNote) return;
    setNote('loading');
    let alive = true;
    getStockNote(sym!, lang)
      .then((r) => alive && setNote(r.ai ? r.note : 'off'))
      .catch(() => alive && setNote(null));
    return () => {
      alive = false;
    };
  }, [sym, noNote, lang, noteTry]);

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
                  {d.symbol}
                  {d.exchange ? ` · ${d.exchange}` : ''}
                </div>
                <div className="sd-name">{term(d.name)}</div>
              </div>
              {d.price != null && (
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
              )}
            </div>

            <div className="sd-body">
              <div className="sd-main">
                {d.tv && d.widget && !tvFailed ? (
                  <TradingViewChart symbol={d.tv} lang={lang} theme={theme === 'navy' ? 'dark' : 'light'} onFail={() => setTvFailed(true)} />
                ) : (
                  <>
                    <div className="cp-note">
                      {t(d.closes.length < 2 ? 'mk.noChart' : tvFailed ? 'mk.tvFailed' : 'mk.ownChart')}
                    </div>
                    <AreaChart closes={d.closes} times={d.times} height={220} format={(v) => fmt(v)} lang={lang} />
                  </>
                )}
                <div className="sd-links">
                  {d.spot && d.widget && <span className="cp-note">{t('mk.spotNote')}</span>}
                  {d.tv && (
                    <SourceLink
                      className="sd-tv"
                      to={{
                        url: `https://www.tradingview.com/symbols/${d.tv.replace(':', '-')}/`,
                        title: `${d.name} (${d.tv})`,
                        source: 'TradingView',
                        kind: 'page',
                      }}
                    >
                      {t('mk.onTradingView')}
                    </SourceLink>
                  )}
                </div>
                {d.price != null && <div className="sd-stats">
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
                </div>}
              </div>

              <aside className="sd-side">
                {!noNote && <div className="cp-sechd">{t('mk.aiNote')}</div>}
                {!noNote && note === 'loading' && (
                  <>
                    <div className="brief-empty">{t('brief.generating')}</div>
                    {[80, 95, 70].map((w, i) => (
                      <div className="cp-skel" key={i} style={{ width: `${w}%` }} />
                    ))}
                  </>
                )}
                {!noNote && note === 'off' && <div className="brief-empty">{t('brief.noAi')}</div>}
                {!noNote && note === null && <Retry text={t('brief.failed')} onRetry={() => setNoteTry((n) => n + 1)} />}
                {!noNote && note && typeof note === 'object' && (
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
                {news === 'loading' && <div className="brief-empty">{t('mk.loading')}</div>}
                {news === null && <div className="brief-empty">{t('mk.newsFail')}</div>}
                {Array.isArray(news) && news.length === 0 && <div className="brief-empty">{t('mk.noNews')}</div>}
                <div className="cp-news">
                  {Array.isArray(news) && news.map((n) => (
                    <SourceLink className="cp-nitem" key={n.url || n.title} to={{ url: n.url, title: n.title, source: n.source, publishedMs: n.publishedMs }}>
                      <span className="cp-nmeta">
                        {n.source} · {ago(n.publishedMs)}
                      </span>
                      <span className="cp-ntitle">{n.title}</span>
                    </SourceLink>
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
