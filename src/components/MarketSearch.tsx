// Market search: a company name, ticker, currency pair, commodity or
// EXCHANGE:SYMBOL → matching listings (server/src/markets/search.ts). Picking one
// opens its chart and details, and focuses the company's home country on the globe.
import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { useWorld } from '../state/WorldContext';
import { useLang, type StringKey } from '../i18n';
import { searchMarkets, type SearchHit } from '../services/markets';
import { useTerm } from '../lib/terms';
import { Flag } from './Flag';

const TYPING_MS = 250;

export function MarketSearch({ className = '' }: { className?: string }) {
  const { openStock, openPanel } = useApp();
  const { byIso3 } = useWorld();
  const { t, cname } = useLang();
  /** " · Country", left out when the exchange is already named after it ("Egypt"). */
  const place = (exchange: string, iso3: string | null) => {
    const c = iso3 ? cname(byIso3[iso3], iso3) : '';
    return c && !term(exchange).includes(c) ? ` · ${c}` : '';
  };
  const term = useTerm();
  const id = useId();
  const box = useRef<HTMLFormElement>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [attempt, setAttempt] = useState(0);
  // The result with the text it answers; until that is the current text, it is still searching.
  const [res, setRes] = useState<{ q: string; hits: SearchHit[]; partial: boolean; failed?: boolean } | null>(null);
  const text = q.trim();
  // Enter before the results are in: open the best match once they arrive.
  const enterFor = useRef<string | null>(null);

  const pick = (h: SearchHit) => {
    setOpen(false);
    enterFor.current = null;
    (document.activeElement as HTMLElement | null)?.blur();
    if (h.iso3 && byIso3[h.iso3]) openPanel(h.iso3);
    openStock(h.symbol);
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;

  useEffect(() => {
    if (!text) {
      setRes(null);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      searchMarkets(text, ctl.signal)
        .then((r) => {
          if (ctl.signal.aborted) return;
          setRes({ q: text, ...r });
          setActive(0);
          if (enterFor.current === text && r.hits[0]) pickRef.current(r.hits[0]);
        })
        .catch(() => !ctl.signal.aborted && setRes({ q: text, hits: [], partial: false, failed: true }));
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [text, attempt]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const el = e.target as Element | null;
      // Taps on the on-screen keyboard are typing, not leaving.
      if (box.current?.contains(el) || el?.closest?.('.kb, [data-keyboard]')) return;
      setOpen(false);
    };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);

  const ready = res?.q === text;
  const hits = ready ? res!.hits : [];

  return (
    <form
      ref={box}
      className={`mks ${className}`}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (hits[active]) pick(hits[active]);
        else if (!ready) enterFor.current = text;
      }}
    >
      <input
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        value={q}
        placeholder={t(className.includes('mks-float') ? 'mk.searchPhShort' : 'mk.searchPh')}
        aria-label={t('mk.lookup')}
        aria-expanded={open && !!text}
        aria-controls={id}
        aria-activedescendant={open && hits[active] ? `${id}-${active}` : undefined}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          enterFor.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            if (hits.length) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
          } else if (e.key === 'Escape' && open && text) {
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            setOpen(false);
          }
        }}
      />
      {q && (
        <button type="button" className="mks-x" onClick={() => setQ('')} aria-label={t('mk.clearSearch')}>
          ×
        </button>
      )}
      {open && text && (
        <div className="mks-pop">
          <div id={id} role="listbox" aria-label={t('mk.results')}>
            {hits.map((h, i) => (
              <button
                type="button"
                role="option"
                id={`${id}-${i}`}
                aria-selected={i === active}
                key={h.symbol}
                className={`mks-hit ${i === active ? 'on' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(h)}
              >
                <span className="mks-flag">{h.exchangeIso3 && <Flag iso3={h.exchangeIso3} size={13} />}</span>
                <span className="mks-main">
                  <span className="mks-name">{term(h.name)}</span>
                  <span className="mks-sub">
                    {h.exchange
                      ? `${term(h.exchange)}${place(h.exchange, h.exchangeIso3)}`
                      : t(`mk.kind.${h.kind}` as StringKey)}
                    {h.kind === 'etf' ? ` · ${t('mk.kind.etf')}` : ''}
                    {h.chart === 'none' ? ` · ${t('mk.linkOnly')}` : ''}
                  </span>
                </span>
                <span className="mks-tk">{h.ticker}</span>
              </button>
            ))}
          </div>
          <div className="mks-msg" role="status">
            {!ready && t('mk.searching')}
            {ready && res!.failed && (
              <>
                {t('mk.searchFail')}{' '}
                <button type="button" onClick={() => setAttempt((n) => n + 1)}>
                  {t('ui.retry')}
                </button>
              </>
            )}
            {ready && !res!.failed && hits.length === 0 && t('mk.noHits', { q: text })}
            {ready && res!.partial && ` ${t('mk.partial')}`}
          </div>
        </div>
      )}
    </form>
  );
}
