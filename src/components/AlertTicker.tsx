// "Breaking" strip under the top bar: the most important news of the last
// hours, one entry per incident, picked on the server from ingested stories
// (server/src/world/breaking.ts). Each entry is a real headline with its own
// publisher, link and time. Clicking the headline opens the story in the news
// modal when the app holds it, otherwise the original article in a new tab;
// clicking the country opens its panel. The label opens the news terminal.
// (WFVI market alerts used to scroll here; they live in the Intelligence view.)
import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useWorld } from '../state/WorldContext';
import { useLang, type StringKey } from '../i18n';
import { BREAKING_COLORS, type BreakingItem } from '../services/breaking';

export function AlertTicker() {
  const { breaking: items, news } = useData();
  const { openNews, openPanel } = useApp();
  const { t, cname, ago } = useLang();
  const { byIso3 } = useWorld();

  // Stories the app already has as news items (same article link) open in the news modal.
  const newsIdByUrl = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of news) if (n.url) m.set(n.url, n.id);
    return m;
  }, [news]);
  const newsIdFor = (b: BreakingItem) =>
    [b.url, ...b.more.map((s) => s.url)].map((u) => (u ? newsIdByUrl.get(u) : undefined)).find(Boolean);

  if (items.length === 0) return null;
  const anyBreaking = items.some((b) => b.tier === 'breaking');

  return (
    <div className="alertticker">
      <a className="at-label" href="/terminal" target="_blank" rel="noreferrer" title={t('brk.open')}>
        <span className="at-pulse" aria-hidden="true" />
        {t(anyBreaking ? 'brk.label' : 'brk.labelTop')}
      </a>
      <div className="at-scroll">
        {/* Headlines are long: scroll at a reading pace (about 10 s per story). */}
        <div className="at-track" style={{ animationDuration: `${Math.max(40, items.length * 10)}s` }}>
          {/* The list runs twice for a seamless loop; the copy is hidden from assistive tech and the tab order. */}
          {[...items, ...items].map((b, i) => {
            const copy = i >= items.length;
            const iso3 = b.iso3s[0];
            const country = cname(byIso3[iso3], iso3);
            const newsId = newsIdFor(b);
            const when = ago(b.publishedMs);
            const level = t(`brk.lvl.${b.level}` as StringKey);
            const tab = copy ? -1 : undefined;
            return (
              <span className="at-item" key={b.id + (copy ? ':2' : '')} aria-hidden={copy || undefined}>
                <span className="at-dot" style={{ background: BREAKING_COLORS[b.level] }} title={level} />
                <button
                  type="button"
                  className="at-cc"
                  tabIndex={tab}
                  onClick={() => openPanel(iso3)}
                  title={t('brk.country', { name: country })}
                >
                  {country}
                </button>
                {newsId || !/^https?:\/\//i.test(b.url ?? '') ? (
                  <button
                    type="button"
                    className="at-head"
                    tabIndex={tab}
                    onClick={() => (newsId ? openNews(newsId) : openPanel(iso3))}
                    title={b.title}
                  >
                    {b.title}
                  </button>
                ) : (
                  <a
                    className="at-head"
                    href={b.url ?? undefined}
                    target="_blank"
                    rel="noreferrer noopener"
                    tabIndex={tab}
                    title={`${b.title} — ${t('brk.openSource', { src: b.source })}`}
                  >
                    {b.title}
                  </a>
                )}
                <span className="at-src">
                  <bdi>{b.source}</bdi>
                  {b.outlets > 1 && <> {t('brk.more', { n: b.outlets - 1 })}</>}
                  {' · '}
                  <time dateTime={new Date(b.publishedMs).toISOString()}>{when}</time>
                </span>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
