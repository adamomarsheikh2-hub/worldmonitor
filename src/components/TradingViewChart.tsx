// TradingView's free embeddable "Advanced Chart" widget (official embed script).
import { useEffect, useRef } from 'react';

export function TradingViewChart({ symbol, lang, theme }: { symbol: string; lang: string; theme: 'dark' | 'light' }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    el.innerHTML = '<div class="tradingview-widget-container__widget" style="height:100%;width:100%"></div>';
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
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
    el.appendChild(script);
    return () => {
      el.innerHTML = '';
    };
  }, [symbol, lang, theme]);

  return <div className="tradingview-widget-container tvchart" ref={host} />;
}
