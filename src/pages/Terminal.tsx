// News terminal: a dense, live, news-only view. Follows the country selected on
// the globe (in any tab) or a country picked here; merges Telegram channels and
// news headlines; shows the AI brief for the current focus alongside.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang, type StringKey } from '../i18n';
import { useWorld } from '../state/WorldContext';
import { lastSelection, onSelection } from '../lib/sync';
import { Flag } from '../components/Flag';
import { BriefCard } from '../components/BriefCard';
import { CountryBriefView } from '../components/CountryBrief';
import { ChatWidget } from '../components/ChatWidget';
import { THREAT_COLORS, getFeed, type FeedItem, type ThreatCategory } from '../services/world';

type Kind = 'all' | 'telegram' | 'news';
type Cat = ThreatCategory | 'flagged' | null;
const CATS: ThreatCategory[] = ['conflict', 'terror', 'unrest', 'crisis', 'escalation'];
const POLL_MS = 30000;

export function Terminal() {
  const { t, lang, setLang, ago, cname } = useLang();
  const { index, byIso3, threat } = useWorld();

  const [follow, setFollow] = useState(true);
  const [focus, setFocus] = useState<string | null>(() => lastSelection());
  const [kind, setKind] = useState<Kind>('all');
  const [cat, setCat] = useState<Cat>(null);
  const [q, setQ] = useState('');
  const [live, setLive] = useState(true);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const seenRef = useRef<Set<string>>(new Set());
  const firstLoad = useRef(true);

  // Follow the globe in other tabs.
  useEffect(() => onSelection((iso) => follow && setFocus(iso)), [follow]);

  useEffect(() => {
    document.title = `${t('term.title')} · Asteria Sentinel`;
  }, [t]);

  // Load + poll the feed.
  useEffect(() => {
    let alive = true;
    seenRef.current = new Set();
    firstLoad.current = true;
    const load = () =>
      getFeed({ iso3: focus, kind, cat, q: q.trim() || undefined, limit: 250 })
        .then((list) => {
          if (!alive) return;
          const incoming = new Set<string>();
          if (!firstLoad.current) for (const i of list) if (!seenRef.current.has(i.id)) incoming.add(i.id);
          for (const i of list) seenRef.current.add(i.id);
          firstLoad.current = false;
          setItems(list);
          setFresh(incoming);
        })
        .catch(() => {});
    load();
    const timer = live ? setInterval(load, POLL_MS) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [focus, kind, cat, q, live]);

  const focusEntry = focus ? byIso3[focus] : undefined;
  const focusName = cname(focusEntry, focus ?? '');
  const ft = focus ? threat[focus] : undefined;

  const options = useMemo(
    () => index.map((c) => ({ iso3: c.iso3, label: cname(c) })).sort((a, b) => a.label.localeCompare(b.label)),
    [index, cname],
  );

  const choose = (iso: string | null) => {
    setFollow(false);
    setFocus(iso);
  };

  return (
    <div className="app navy term">
      <header className="term-top">
        <Link to="/app" className="term-back">
          {t('term.back')}
        </Link>
        <div className="term-title">
          <span className="term-dot" />
          {t('term.title')}
        </div>

        <div className="term-focus">
          {focus ? (
            <>
              <Flag iso3={focus} size={13} />
              <strong>{focusName}</strong>
              {ft && (
                <span className="term-threat" style={{ background: THREAT_COLORS[ft.level] }}>
                  {ft.score}
                </span>
              )}
              <button className="term-x" onClick={() => choose(null)} aria-label={t('term.world')}>
                ×
              </button>
            </>
          ) : (
            <strong>{t('term.world')}</strong>
          )}
        </div>

        <input
          className="term-pick"
          list="term-countries"
          placeholder="ISO / country…"
          value={pick}
          onChange={(e) => {
            const v = e.target.value;
            setPick(v);
            const hit = options.find((o) => o.label.toLowerCase() === v.toLowerCase() || o.iso3 === v.toUpperCase());
            if (hit) {
              choose(hit.iso3);
              setPick('');
            }
          }}
        />
        <datalist id="term-countries">
          {options.map((o) => (
            <option key={o.iso3} value={o.label} />
          ))}
        </datalist>

        <label className={`term-toggle ${follow ? 'on' : ''}`}>
          <input
            type="checkbox"
            checked={follow}
            onChange={(e) => {
              setFollow(e.target.checked);
              if (e.target.checked) setFocus(lastSelection());
            }}
          />
          {t('term.follow')}
        </label>

        <button className={`term-live ${live ? 'on' : ''}`} onClick={() => setLive((l) => !l)}>
          <span className="term-live-dot" />
          {live ? t('term.live') : t('term.paused')}
        </button>
        <div className="term-lang">
          {(['en', 'de'] as const).map((l) => (
            <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      <div className="term-filters">
        <div className="term-seg">
          {(['all', 'telegram', 'news'] as const).map((k) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'all' ? t('term.all') : t(`term.source.${k}` as StringKey)}
            </button>
          ))}
        </div>
        <div className="term-seg">
          <button className={cat === null ? 'on' : ''} onClick={() => setCat(null)}>
            {t('term.all')}
          </button>
          <button className={cat === 'flagged' ? 'on' : ''} onClick={() => setCat('flagged')}>
            {t('term.flagged')}
          </button>
          {CATS.map((c) => (
            <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
              <span className={`term-cdot c-${c}`} />
              {t(`cat.${c}` as StringKey)}
            </button>
          ))}
        </div>
        <input className="term-q" placeholder={t('term.filter')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="term-count">{t('term.items', { n: items.length })}</span>
      </div>

      <div className="term-main">
        <div className="term-feed" role="feed">
          {items.length === 0 && <div className="term-empty">{t('term.empty')}</div>}
          {items.map((i) => {
            const isOpen = open === i.id;
            return (
              <article
                key={i.id}
                className={`term-row ${fresh.has(i.id) ? 'fresh' : ''} ${isOpen ? 'open' : ''}`}
                onClick={() => setOpen(isOpen ? null : i.id)}
              >
                <time className="term-time" title={new Date(i.publishedMs).toLocaleString()}>
                  {new Date(i.publishedMs).toLocaleTimeString(lang === 'de' ? 'de-DE' : 'en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  <span>{ago(i.publishedMs)}</span>
                </time>
                <span className={`term-kind k-${i.kind}`}>{i.kind === 'telegram' ? 'TG' : 'NEWS'}</span>
                <span className="term-src" title={i.sourceNote}>
                  {i.source}
                </span>
                <span className="term-cc">
                  {i.countries.slice(0, 3).map((c) => (
                    <button
                      key={c}
                      className="term-ccb"
                      title={cname(byIso3[c], c)}
                      onClick={(e) => {
                        e.stopPropagation();
                        choose(c);
                      }}
                    >
                      <Flag iso3={c} size={9} /> {c}
                    </button>
                  ))}
                </span>
                <span className="term-head">
                  {i.categories.map((c) => (
                    <span key={c} className={`term-tag c-${c}`}>
                      {t(`cat.${c}` as StringKey)}
                    </span>
                  ))}
                  {i.title}
                </span>
                {isOpen && (
                  <div className="term-more" onClick={(e) => e.stopPropagation()}>
                    {i.text && i.text !== i.title && <p>{i.text}</p>}
                    {i.sourceNote && <div className="term-note">{i.sourceNote}</div>}
                    <a href={i.url} target="_blank" rel="noreferrer">
                      {i.url.replace(/^https?:\/\//, '').slice(0, 70)} ↗
                    </a>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <aside className="term-side">
          <div className="term-side-hd">{focus ? `${t('tab.briefing')} · ${focusName}` : t('rail.brief')}</div>
          {focus ? <CountryBriefView iso3={focus} /> : <BriefCard onCountry={choose} />}
        </aside>
      </div>

      <ChatWidget iso3={focus} focusName={focus ? focusName : undefined} className="in-term" />
    </div>
  );
}
