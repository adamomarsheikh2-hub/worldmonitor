// "What changed today": a compact daily digest across all countries — threat
// bands crossed, biggest score moves, new war floors, notable new events,
// ceasefires and the World Tension change vs about 24 h ago. Deterministic from
// the app's own scores and events (GET /api/world/changes); an optional
// AI-generated summary of those same items sits on top, clearly labelled.
// The button lives in the top bar; the drawer renders inside .app (theme vars).
import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useApp } from '../state/AppContext';
import { useWorld } from '../state/WorldContext';
import { useLang, appLocale, type StringKey } from '../i18n';
import { ESC_LAYER, useDialogFocus, useEscape } from '../lib/useEscape';
import { THREAT_COLORS } from '../services/world';
import { getChanges, type ChangeEvent, type ChangeFloor, type ChangeMover, type ChangeSource, type ChangesDigest } from '../services/changes';
import { Flag } from './Flag';
import { SourceLink } from './SourceLink';
import './changes.css';

// ---- shared state (button in the top bar, drawer in App) -------------------------
interface State {
  open: boolean;
  data: ChangesDigest | null;
  lang: string | null;
  error: boolean;
  loading: boolean;
}
let state: State = { open: false, data: null, lang: null, error: false, loading: false };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const useChanges = () => useSyncExternalStore(subscribe, () => state);

let inflight: Promise<void> | null = null;
function load(lang: string): Promise<void> {
  if (inflight) return inflight;
  set({ loading: true });
  inflight = getChanges(lang)
    .then((data) => set({ data, lang, error: false }))
    .catch(() => set({ error: true }))
    .finally(() => {
      inflight = null;
      set({ loading: false });
    });
  return inflight;
}

const REFRESH_MS = 10 * 60 * 1000;

/** Top-bar button: "Today" with the number of band changes. */
export function ChangesButton() {
  const { data, open } = useChanges();
  const { t, lang } = useLang();

  useEffect(() => {
    void load(lang);
    const id = setInterval(() => void load(lang), REFRESH_MS);
    return () => clearInterval(id);
  }, [lang]);

  const count = data
    ? data.newlyHigh.length + data.bandUp.length + data.bandDown.length + data.newFloors.length
    : 0;

  return (
    <button
      type="button"
      className="chgbtn"
      onClick={() => {
        set({ open: !state.open });
        void load(lang);
      }}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={count ? t('chg.btnAria', { n: count }) : t('chg.title')}
      title={t('chg.title')}
    >
      <span className="chgic" aria-hidden>
        ⇅
      </span>
      <span className="chgtxt">{t('chg.btn')}</span>
      {count > 0 && <span className="chgcount">{count}</span>}
    </button>
  );
}

// ---- drawer ----------------------------------------------------------------------
export function ChangesDrawer() {
  const { open, data, error, loading, lang: dataLang } = useChanges();
  const { t, ago, lang } = useLang();
  const close = useCallback(() => set({ open: false }), []);
  useEscape(open, ESC_LAYER.changes, close);
  const dlg = useRef<HTMLDivElement>(null);
  useDialogFocus(open, dlg);

  // Language switch while open: refetch so the AI summary follows.
  useEffect(() => {
    if (open && dataLang && dataLang !== lang) void load(lang);
  }, [open, lang, dataLang]);
  // While an AI summary is being written, check back shortly.
  useEffect(() => {
    if (!open || !data?.ai.generating) return;
    const id = setTimeout(() => void load(lang), 15000);
    return () => clearTimeout(id);
  }, [open, data, lang]);

  if (!open) return null;

  const d = data;
  const nothing =
    d &&
    !d.newlyHigh.length &&
    !d.bandUp.length &&
    !d.bandDown.length &&
    !d.movers.length &&
    !d.newFloors.length &&
    !d.events.length &&
    !d.deesc.length;

  return (
    <div className="scrim drawerscrim chgscrim" onClick={close}>
      <div
        className="drawer chgdrawer"
        ref={dlg}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chg-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawerhd">
          <div>
            <div className="drawertitle" id="chg-title">
              {t('chg.title')}
            </div>
            <div className="drawersub">
              {!d
                ? t('chg.loading')
                : d.baseline && !d.baseline.partial
                  ? t('chg.sub', { ago: ago(d.baseline.ts) })
                  : t('chg.subToday')}
            </div>
          </div>
          <button className="mclose" aria-label={t('ui.close')} onClick={close}>
            ✕
          </button>
        </div>
        <div className="drawerbody chgbody" aria-busy={loading}>
          {error && !d && <p className="chgnote">{t('chg.error')}</p>}
          {!d && !error && <p className="chgnote">{t('chg.loading')}</p>}
          {d && (
            <>
              <Building d={d} />
              <AiSummary d={d} />
              <Tension d={d} />
              <Section title={t('chg.newlyHigh')} items={d.newlyHigh} render={(m) => <MoverRow m={m} key={m.id} close={close} />} />
              <Section title={t('chg.bandUp')} items={d.bandUp} render={(m) => <MoverRow m={m} key={m.id} close={close} />} />
              <Section title={t('chg.bandDown')} items={d.bandDown} render={(m) => <MoverRow m={m} key={m.id} close={close} />} />
              <Section title={t('chg.movers')} items={d.movers} render={(m) => <MoverRow m={m} key={m.id} close={close} />} />
              <Section title={t('chg.floors')} items={d.newFloors} render={(f) => <FloorRow f={f} key={f.id} close={close} />} />
              <Section title={t('chg.events')} items={d.events} render={(e) => <EventRow e={e} key={e.id} close={close} />} />
              <Section title={t('chg.deesc')} items={d.deesc} render={(e) => <EventRow e={e} key={e.id} close={close} />} />
              {nothing && <p className="chgnote">{d.baseline ? t('chg.quiet') : t('chg.noEvents')}</p>}
              <p className="chgfoot">{t('chg.foot', { method: d.methodVersion })}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Building({ d }: { d: ChangesDigest }) {
  const { t, ago } = useLang();
  if (d.baseline && !d.baseline.partial) return null;
  return (
    <p className="chgbuild" role="note">
      {d.baseline
        ? t('chg.partial', { ago: ago(d.baseline.ts) })
        : t('chg.building')}
    </p>
  );
}

function AiSummary({ d }: { d: ChangesDigest }) {
  const { t, ago } = useLang();
  const s = d.ai.summary;
  if (!d.ai.enabled || (!s && !d.ai.generating)) return null;
  const labelOf = (id: string): string => {
    if (id === 't') return t('tension.title');
    const all = [...d.newlyHigh, ...d.bandUp, ...d.bandDown, ...d.movers, ...d.newFloors];
    const c = all.find((x) => x.id === id);
    if (c) return c.name;
    const e = [...d.events, ...d.deesc].find((x) => x.id === id);
    return e ? (e.title.length > 42 ? `${e.title.slice(0, 40)}…` : e.title) : id;
  };
  const jump = (id: string) => {
    const el = document.getElementById(`chg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  };
  return (
    <section className="chgai" aria-label={t('chg.aiAria')}>
      <div className="chgai-hd">
        <span className="chgai-badge">{t('chg.ai')}</span>
        {s && (
          <span className="chgfaint">
            {ago(s.generatedAt)}
            {s.model ? ` · ${s.model}` : ''}
          </span>
        )}
      </div>
      {s ? <p className="chgai-txt">{s.text}</p> : <p className="chgai-txt chgfaint">{t('chg.aiWriting')}</p>}
      {s && s.cites.length > 0 && (
        <div className="chgcites">
          <span className="chgfaint">{t('chg.aiFrom')}</span>
          {s.cites.map((id) => (
            <button type="button" key={id} className="chgcite" onClick={() => jump(id)}>
              {labelOf(id)}
            </button>
          ))}
        </div>
      )}
      <p className="chgfaint chgai-note">{t('chg.aiNote')}</p>
    </section>
  );
}

function Tension({ d }: { d: ChangesDigest }) {
  const { t } = useLang();
  const tn = d.tension;
  if (!tn) return null;
  const delta = tn.then == null ? null : tn.now - tn.then;
  const lbl = (l: string) => t(`tension.${l}` as StringKey);
  return (
    <div className="chgtension" id="chg-t" tabIndex={-1}>
      <span className="chgtension-k">{t('tension.title')}</span>
      <span className="chgtension-v">
        {tn.then != null && (
          <>
            {tn.then} <span className="chgfaint">→</span>{' '}
          </>
        )}
        <b>{tn.now}</b> <span className="chgfaint">{lbl(tn.labelNow)}</span>
      </span>
      {delta != null && <Delta n={delta} />}
      {tn.labelThen && tn.labelThen !== tn.labelNow && (
        <span className="chgfaint chgtension-band">
          {lbl(tn.labelThen)} → {lbl(tn.labelNow)}
        </span>
      )}
    </div>
  );
}

function Section<T>({ title, items, render }: { title: string; items: T[]; render: (x: T) => ReactNode }) {
  if (!items.length) return null;
  return (
    <section className="drawersec chgsec">
      <h3 className="drawerseclbl">
        {title}
        <span className="drawerseccount">{items.length}</span>
      </h3>
      <ul className="chglist">{items.map(render)}</ul>
    </section>
  );
}

function Delta({ n }: { n: number }) {
  const { t } = useLang();
  const cls = n > 0 ? 'up' : n < 0 ? 'down' : '';
  return (
    <span className={`chgdelta ${cls}`} aria-label={t(n > 0 ? 'chg.ariaUp' : 'chg.ariaDown', { n: Math.abs(n) })}>
      {n > 0 ? '▲' : n < 0 ? '▼' : ''}
      {Math.abs(n)}
    </span>
  );
}

function CountryBtn({ iso3, fallback, close }: { iso3: string; fallback: string; close: () => void }) {
  const { openPanel } = useApp();
  const { byIso3 } = useWorld();
  const { cname, t } = useLang();
  const name = cname(byIso3[iso3], fallback);
  return (
    <button
      type="button"
      className="chgcountry"
      onClick={() => {
        openPanel(iso3);
        close();
      }}
      aria-label={t('chg.openCountry', { name })}
    >
      <Flag iso3={iso3} size={12} />
      <span>{name}</span>
    </button>
  );
}

function Sources({ list }: { list: ChangeSource[] }) {
  const { ago, t } = useLang();
  if (!list.length) return null;
  const full = (ms: number) => new Date(ms).toLocaleString(appLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <ul className="chgsrcs">
      {list.map((s, i) => {
        const meta = (
          <span className="chgsrc-meta">
            <bdi>{s.source}</bdi> · <time dateTime={new Date(s.publishedMs).toISOString()}>{ago(s.publishedMs)}</time>
          </span>
        );
        const tip = `${t('chg.published')} ${full(s.publishedMs)}${s.retrievedMs ? ` · ${t('chg.retrieved')} ${full(s.retrievedMs)}` : ''}`;
        return (
          <li key={i} title={tip}>
            {s.url && /^https?:\/\//i.test(s.url) ? (
              <SourceLink to={{ url: s.url, title: s.title, source: s.source, publishedMs: s.publishedMs }} className="chgsrc">
                <span className="chgsrc-t">{s.title}</span>
                {meta}
              </SourceLink>
            ) : (
              <span className="chgsrc">
                <span className="chgsrc-t">{s.title}</span>
                {meta}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function MoverRow({ m, close }: { m: ChangeMover; close: () => void }) {
  const { t, num } = useLang();
  const lvl = (l: string) => t(`lvl.${l}` as StringKey);
  return (
    <li className="chgrow" id={`chg-${m.id}`} tabIndex={-1}>
      <div className="chgrow-hd">
        <CountryBtn iso3={m.iso3} fallback={m.name} close={close} />
        <span className="chgscore">
          {m.from} <span className="chgfaint">→</span> <b style={{ color: THREAT_COLORS[m.levelTo] }}>{m.to}</b>
        </span>
        <Delta n={m.delta} />
      </div>
      <div className="chgrow-sub">
        {m.levelFrom !== m.levelTo ? (
          <span>
            {lvl(m.levelFrom)} → <b style={{ color: THREAT_COLORS[m.levelTo] }}>{lvl(m.levelTo)}</b>
          </span>
        ) : (
          <span>{lvl(m.levelTo)}</span>
        )}
        {m.driver && (
          <span className="chgfaint">
            {' · '}
            {t('chg.driver', {
              part: t(`sc.ch.${m.driver.key}` as StringKey),
              pts: `${m.driver.delta > 0 ? '+' : '−'}${num(Math.abs(m.driver.delta), 1)}`,
            })}
          </span>
        )}
      </div>
      <Sources list={m.sources} />
    </li>
  );
}

function FloorRow({ f, close }: { f: ChangeFloor; close: () => void }) {
  const { t } = useLang();
  return (
    <li className="chgrow" id={`chg-${f.id}`} tabIndex={-1}>
      <div className="chgrow-hd">
        <CountryBtn iso3={f.iso3} fallback={f.name} close={close} />
        <span className="chgscore">
          <b>{f.score}</b>
        </span>
      </div>
      <div className="chgrow-sub">{t('chg.floorLine', { floor: f.floor })}</div>
      <Sources list={f.sources} />
    </li>
  );
}

function EventRow({ e, close }: { e: ChangeEvent; close: () => void }) {
  const { t, num } = useLang();
  return (
    <li className={`chgrow chgev ch-${e.channel}`} id={`chg-${e.id}`} tabIndex={-1}>
      <div className="chgrow-hd chgev-hd">
        <span className="chgev-tag">{t(`chg.ch.${e.channel}` as StringKey)}</span>
        {e.deaths != null && e.deaths > 0 && (
          <span className="chgdeaths">{t('chg.deaths', { n: e.deaths, nf: num(e.deaths, 0) })}</span>
        )}
      </div>
      <div className="chgev-countries">
        {e.iso3s.slice(0, 4).map((iso) => (
          <CountryBtn key={iso} iso3={iso} fallback={iso} close={close} />
        ))}
      </div>
      <Sources list={e.sources} />
    </li>
  );
}
