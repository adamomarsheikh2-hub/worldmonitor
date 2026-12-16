// AI world brief (refreshed every 6h on the server), in the UI language.
import { useEffect, useState } from 'react';
import { appLocale, useLang, type StringKey } from '../i18n';
import { useWorld } from '../state/WorldContext';
import { Retry } from './Retry';
import { getWorldBrief, type WorldBrief } from '../services/world';

export function BriefCard({ onCountry, compact = false }: { onCountry?: (iso3: string) => void; compact?: boolean }) {
  const { t, lang, ago, cname } = useLang();
  const { byIso3 } = useWorld();
  const [attempt, setAttempt] = useState(0);
  const [brief, setBrief] = useState<WorldBrief | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'generating' | 'none' | 'noai' | 'failed' | 'error'>('loading');
  const [expanded, setExpanded] = useState(!compact);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;
    let retry = attempt > 0;
    setBrief(null);
    setState('loading');
    const load = () =>
      getWorldBrief(lang, retry)
        .then((r) => {
          if (!alive) return;
          fails = 0;
          retry = false;
          setBrief(r.brief);
          setState(r.brief ? 'ok' : !r.ai ? 'noai' : r.generating ? 'generating' : r.reason === 'failed' ? 'failed' : 'none');
          // While a brief is being written (or none exists yet), check back soon.
          timer = setTimeout(load, r.generating || !r.brief ? 20000 : 10 * 60 * 1000);
        })
        .catch(() => {
          if (!alive) return;
          // A failed request (deploy, network blip) must not end the polling:
          // keep any brief already shown and retry with backoff (5s … 5 min).
          fails += 1;
          setState((s) => (s === 'ok' ? s : 'error'));
          timer = setTimeout(load, Math.min(5000 * 2 ** (fails - 1), 5 * 60 * 1000));
        });
    load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [lang, attempt]);

  if (state === 'loading') return <div className="brief brief-empty">{t('mk.loading')}</div>;
  if (!brief && (state === 'failed' || state === 'error')) {
    return <Retry text={t(state === 'failed' ? 'brief.failed' : 'brief.loadFailed')} onRetry={() => setAttempt((n) => n + 1)} />;
  }
  if (!brief) {
    return (
      <div className="brief brief-empty">
        {state === 'noai'
          ? t('brief.noAi')
          : state === 'generating'
          ? t('brief.generating')
          : t('brief.none')}
      </div>
    );
  }

  return (
    <div className="brief">
      <div className="brief-head">{brief.headline}</div>
      <p className="brief-sum">{brief.summary}</p>
      {expanded && (
        <>
          {brief.sections.map((s) => (
            <div className="brief-sec" key={s.title}>
              <div className="brief-sec-t">{s.title}</div>
              <p>{s.body}</p>
            </div>
          ))}
          {brief.watch.length > 0 && (
            <div className="brief-sec">
              <div className="brief-sec-t">{t('brief.watch')}</div>
              {brief.watch.map((w) => (
                <button key={w.iso3} className="brief-watch" onClick={() => onCountry?.(w.iso3)}>
                  <strong>{cname(byIso3[w.iso3], w.country)}</strong> — {w.reason}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div className="brief-foot">
        <span>
          {t('brief.ai', { time: ago(brief.generatedAt) })}
          {brief.tension && (
            <span className="brief-asof">
              {t('brief.asof', {
                clock: new Date(brief.generatedAt).toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit' }),
                score: brief.tension.score,
                label: t(`tension.${brief.tension.label}` as StringKey),
              })}
            </span>
          )}
        </span>
        {compact && (
          <button className="brief-toggle" onClick={() => setExpanded((e) => !e)}>
            {expanded ? t('brief.less') : t('brief.more')}
          </button>
        )}
      </div>
    </div>
  );
}
