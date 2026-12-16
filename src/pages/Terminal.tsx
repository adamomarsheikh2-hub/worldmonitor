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
import { Reader } from '../components/Reader';
import { SourceLink } from '../components/SourceLink';
import { KeyboardSetting } from '../components/TouchKeyboard';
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
  // The entries with the query they answer: until that matches the filters
  // picked, the list is still loading.
  const [loaded, setLoaded] = useState<{ key: string; items: FeedItem[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [term, setTerm] = useState('');
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const seenRef = useRef<Set<string>>(new Set());
  const firstLoad = useRef(true);

  // Follow the globe in other tabs.
  useEffect(() => onSelection((iso) => follow && setFocus(iso)), [follow]);

  useEffect(() => {
    const before = document.title;
    document.title = `${t('term.title')} · Asteria Sentinel`;
    return () => {
      document.title = before;
    };
  }, [t]);

  // Ask the server once typing pauses, not on every letter.
  useEffect(() => {
    const id = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const key = JSON.stringify([focus, kind, cat, term]);

  // Load + poll the feed.
  useEffect(() => {
    let alive = true;
    seenRef.current = new Set();
    firstLoad.current = true;
    const load = () =>
      getFeed({ iso3: focus, kind, cat, q: term || undefined, limit: 250 })
        .then((list) => {
          if (!alive) return;
          const incoming = new Set<string>();
          if (!firstLoad.current) for (const i of list) if (!seenRef.current.has(i.id)) incoming.add(i.id);
          for (const i of list) seenRef.current.add(i.id);
          firstLoad.current = false;
          setLoaded({ key, items: list });
          setFailed(null);
          setFresh(incoming);
        })
        .catch(() => alive && setFailed(key));
    load();
    const timer = live ? setInterval(load, POLL_MS) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [focus, kind, cat, term, key, live, attempt]);

  const items = loaded?.items ?? [];
  const error = failed === key;
  const loading = !error && (loaded?.key !== key || q.trim() !== term);
  const filtered = !!focus || kind !== 'all' || cat !== null || !!term;
  const retry = () => {
    setFailed(null);
    setAttempt((n) => n + 1);
  };

  const focusEntry = focus ? byIso3[focus] : undefined;
  const focusName = cname(focusEntry, focus ?? '');
  const ft = focus ? threat[focus] : undefined;

  const options = useMemo(
    () => index.map((c) => ({ iso3: c.iso3, label: cname(c) })).sort((a, b) => a.label.localeCompare(b.label, lang)),
    [index, cname, lang],
  );

  // Country picker: names starting with the text first, then those containing it.
  const matches = useMemo(() => {
    const s = pick.trim().toLowerCase();
    if (!s) return [];
    const rank = (o: { iso3: string; label: string }) => {
      const l = o.label.toLowerCase();
      return o.iso3.toLowerCase() === s || l === s ? 0 : l.startsWith(s) ? 1 : l.includes(s) ? 2 : 3;
    };
    return options
      .map((o) => ({ ...o, r: rank(o) }))
      .filter((o) => o.r < 3)
      .sort((a, b) => a.r - b.r)
      .slice(0, 7);
  }, [pick, options]);
  const pickCountry = (iso: string) => {
    choose(iso);
    setPick('');
    (document.activeElement as HTMLElement | null)?.blur(); // done typing
  };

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

        <form
          className="term-pickbox"
          onSubmit={(e) => {
            e.preventDefault();
            if (matches[0]) pickCountry(matches[0].iso3);
          }}
        >
          <input
            className="term-pick"
            placeholder={t('term.pick')}
            aria-label={t('term.pick')}
            autoComplete="off"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            onBlur={() => setTimeout(() => setPick((p) => (document.activeElement?.closest('.term-opts') ? p : '')), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPick('');
            }}
          />
          {pick.trim() && (
            <div className="term-opts">
              {matches.map((o) => (
                <button type="button" key={o.iso3} onMouseDown={(e) => e.preventDefault()} onClick={() => pickCountry(o.iso3)}>
                  <Flag iso3={o.iso3} size={11} /> {o.label}
                </button>
              ))}
              {matches.length === 0 && <span>{t('term.noCountry')}</span>}
            </div>
          )}
        </form>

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
        <KeyboardSetting className="term-kb" />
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
        <span className="term-count" role="status">
          {loading ? t('term.loading') : error && loaded?.key !== key ? '' : t('term.items', { n: items.length })}
        </span>
      </div>

      <div className="term-main">
        <div className={`term-feed ${loading && loaded ? 'stale' : ''}`} role="feed" aria-busy={loading}>
          {error && (
            <div className="term-empty" role="alert">
              <p>{t(loaded?.key === key ? 'term.stale' : 'term.error')}</p>
              <button type="button" className="term-btn" onClick={retry}>
                {t('globe.retry')}
              </button>
            </div>
          )}
          {loading && items.length === 0 && (
            <div className="term-empty">
              <p>
                <span className="term-spin" aria-hidden="true" />
                {t('term.loading')}
              </p>
              {[92, 78, 86, 64, 81, 70].map((w) => (
                <div className="cp-skel" key={w} style={{ width: `${w}%` }} />
              ))}
            </div>
          )}
          {!loading && !error && items.length === 0 && (
            <div className="term-empty">
              <p>{t(filtered ? 'term.empty' : 'term.none')}</p>
              {filtered && (
                <button
                  type="button"
                  className="term-btn"
                  onClick={() => {
                    setKind('all');
                    setCat(null);
                    setQ('');
                    choose(null);
                  }}
                >
                  {t('term.clear')}
                </button>
              )}
            </div>
          )}
          {(error && loaded?.key !== key ? [] : items).map((i) => {
            const isOpen = open === i.id;
            return (
              <article
                key={i.id}
                className={`term-row ${fresh.has(i.id) ? 'fresh' : ''} ${isOpen ? 'open' : ''}`}
                onClick={() => setOpen(isOpen ? null : i.id)}
              >
                <time className="term-time" title={new Date(i.publishedMs).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB')}>
                  {new Date(i.publishedMs).toLocaleTimeString(lang === 'de' ? 'de-DE' : 'en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  <span>{ago(i.publishedMs)}</span>
                </time>
                <span className={`term-kind k-${i.kind}`}>{i.kind === 'telegram' ? 'TG' : t('term.source.news').toUpperCase()}</span>
                <span className="term-src" title={(lang === 'de' && i.sourceNoteDe) || i.sourceNote}>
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
                    {i.sourceNote && <div className="term-note">{(lang === 'de' && i.sourceNoteDe) || i.sourceNote}</div>}
                    <SourceLink to={{ url: i.url, title: i.title, source: i.source, publishedMs: i.publishedMs }} className="term-btn">
                      {t('rail.read')}
                    </SourceLink>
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
      <Reader />
    </div>
  );
}
