// AI country brief (generated on first request, cached 6h server-side).
import { useEffect, useState } from 'react';
import { useLang } from '../i18n';
import { Retry } from './Retry';
import { getCountryBrief, type CountryBrief } from '../services/world';

const cache = new Map<string, { at: number; b: CountryBrief | null; ai: boolean }>();

export function CountryBriefView({ iso3 }: { iso3: string }) {
  const { t, lang, ago } = useLang();
  const [attempt, setAttempt] = useState(0);
  const key = `${iso3}:${lang}`;
  const [state, setState] = useState<{ b: CountryBrief | null; ai: boolean } | 'loading' | 'error'>(() => {
    const hit = cache.get(key);
    return hit && Date.now() - hit.at < 10 * 60 * 1000 ? { b: hit.b, ai: hit.ai } : 'loading';
  });

  useEffect(() => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) {
      setState({ b: hit.b, ai: hit.ai });
      return;
    }
    setState('loading');
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    const load = () =>
      getCountryBrief(iso3, lang)
        .then((r) => {
          // Cache real briefs only: a null one (generation failed or still
          // running) would otherwise pin "Couldn't write a brief" for 10 minutes.
          if (r.brief) cache.set(key, { at: Date.now(), b: r.brief, ai: r.ai });
          if (alive) setState({ b: r.brief, ai: r.ai });
        })
        .catch(() => {
          if (!alive) return;
          // Transient failure: retry a few times with backoff before giving up.
          if (tries < 3) {
            timer = setTimeout(load, 3000 * 2 ** tries++);
          } else setState('error');
        });
    load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [iso3, lang, key, attempt]);

  if (state === 'loading') {
    return (
      <div className="brief">
        <div className="brief-empty">{t('brief.generating')}</div>
        {[70, 92, 85, 60].map((w, i) => (
          <div className="cp-skel" key={i} style={{ width: `${w}%` }} />
        ))}
      </div>
    );
  }
  if (state === 'error' || (!state.b && state.ai)) {
    return <Retry text={t('brief.failed')} onRetry={() => setAttempt((n) => n + 1)} />;
  }
  if (!state.b) return <div className="brief brief-empty">{t('brief.noAi')}</div>;

  const b = state.b;
  return (
    <div className="brief">
      <div className="brief-head">{b.headline}</div>
      <p className="brief-sum">{b.situation}</p>
      {b.developments.length > 0 && (
        <div className="brief-sec">
          <div className="brief-sec-t">{t('brief.developments')}</div>
          <ul>
            {b.developments.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}
      {b.outlook && (
        <div className="brief-sec">
          <div className="brief-sec-t">{t('brief.outlook')}</div>
          <p>{b.outlook}</p>
        </div>
      )}
      {b.watch.length > 0 && (
        <div className="brief-sec">
          <div className="brief-sec-t">{t('brief.indicators')}</div>
          <ul>
            {b.watch.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="brief-foot">
        {b.depth === 'short' && <span>{t('brief.short')}</span>}
        <span>{t('brief.ai', { time: ago(b.generatedAt) })}</span>
      </div>
    </div>
  );
}
