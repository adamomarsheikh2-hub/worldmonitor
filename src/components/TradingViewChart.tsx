// TradingView's free embeddable "Advanced Chart" widget (official embed script),
// in a sandboxed frame: without allow-top-navigation nothing in it can move this
// page elsewhere, and without allow-popups its logo opens no tab (fullscreen on
// a touchscreen there is no way back from one). The logo stays visible, and
// StockDetail links to TradingView in the in-page reader.
// Terms, coverage and attribution: docs/providers/tradingview.md.
import { useEffect, useMemo, useRef } from 'react';
import { useLang } from '../i18n';

const SRC = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';

export function TradingViewChart({
  symbol,
  lang,
  theme,
  onFail,
}: {
  symbol: string;
  lang: string;
  theme: 'dark' | 'light';
  /** The widget's script could not be loaded (offline, blocked). */
  onFail?: () => void;
}) {
  const { t } = useLang();
  const frame = useRef<HTMLIFrameElement>(null);
  const doc = useMemo(() => {
    const cfg = JSON.stringify({
      autosize: true,
      symbol,
      interval: 'D',
      timezone: 'Etc/UTC',
      theme,
      style: '1',
      locale: lang === 'de' ? 'de_DE' : 'en',
      allow_symbol_change: false,
      hide_side_toolbar: true,
      withdateranges: true,
      details: false,
      calendar: false,
      support_host: 'https://www.tradingview.com',
    }).replace(/</g, '\\u003c');
    return (
      '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden}</style>' +
      '<div class="tradingview-widget-container" style="height:100%;width:100%">' +
      '<div class="tradingview-widget-container__widget" style="height:100%;width:100%"></div>' +
      `<script async src="${SRC}" onerror="parent.postMessage('tv-fail','*')">${cfg}</` +
      'script></div>'
    );
  }, [symbol, lang, theme]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data === 'tv-fail' && e.source === frame.current?.contentWindow) onFail?.();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onFail]);

  return (
    <iframe
      ref={frame}
      className="tvchart"
      title={t('mk.chartOf', { s: symbol })}
      sandbox="allow-scripts allow-same-origin"
      srcDoc={doc}
    />
  );
}
