// TradingView's free embeddable "Advanced Chart" widget (official embed script).
import { useEffect, useRef } from 'react';

const SRC = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';

export function TradingViewChart({ symbol, lang, theme }: { symbol: string; lang: string; theme: 'dark' | 'light' }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // A fresh container per run: the embed script finds its own parent via
    // document.currentScript, so it must still be in the document when it runs.
    const box = document.createElement('div');
    box.style.cssText = 'height:100%;width:100%';
    box.innerHTML = '<div class="tradingview-widget-container__widget" style="height:100%;width:100%"></div>';
    const script = document.createElement('script');
    script.src = SRC;
    script.async = true;
    script.type = 'text/javascript';
    script.innerHTML = JSON.stringify({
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
    });
    let ran = false;
    let stale = false;
    const done = () => {
      ran = true;
      if (stale) box.remove();
    };
    script.addEventListener('load', done);
    script.addEventListener('error', done);
    box.appendChild(script);
    el.appendChild(box);
    return () => {
      // Removing the script before it has executed makes TradingView's code
      // throw (its parent is null). Hide the stale container and drop it once
      // the script has run; if it already ran, drop it now.
      stale = true;
      if (ran) box.remove();
      else box.style.display = 'none';
    };
  }, [symbol, lang, theme]);

  return <div className="tradingview-widget-container tvchart" ref={host} />;
}
