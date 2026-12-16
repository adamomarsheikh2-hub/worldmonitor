import { useEffect, useRef, useState } from 'react';
import * as api from '../services/api';
import { useLang, type StringKey } from '../i18n';

type Tone = 'ok' | 'warn' | 'down' | 'off';

/** Top-bar source-health indicator, reflecting the last real ingest cycle. */
export function HealthStatus() {
  const { t, ago } = useLang();
  const st = (label: string) => t(`hs.${label}` as StringKey);
  const [status, setStatus] = useState<api.StatusResponse | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // The popover hangs from the top bar (so it can sit below the Breaking
  // strip): put it under the button, inside the bar's width.
  const [left, setLeft] = useState(0);
  const toggle = () => {
    const bar = ref.current?.closest('.topbar')?.getBoundingClientRect();
    const btn = ref.current?.getBoundingClientRect();
    if (bar && btn) {
      const w = Math.min(360, bar.width);
      setLeft(Math.max(0, Math.min(bar.width - w, btn.left + btn.width / 2 - w / 2 - bar.left)));
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .getStatus()
        .then((s) => {
          if (alive) setStatus(s);
        })
        .catch(() => {});
    load();
    const poll = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const rows: { name: string; tone: Tone; label: string; ts: number | null }[] = status
    ? [
        {
          name: `${t('hs.news')} · ${t('hs.rss')}`,
          tone: status.publishers?.ok ? 'ok' : 'warn',
          label: status.publishers?.ok ? 'Operational' : 'Limited',
          ts: status.publishers?.lastOk ?? null,
        },
        {
          name: `${t('hs.news')} · Google News`,
          tone: status.news.ok ? 'ok' : 'down',
          label: status.news.ok ? 'Operational' : 'Unavailable',
          ts: status.news.lastOk,
        },
        {
          name: `${t('hs.policy')} · ${t('hs.policySrc')}`,
          tone: status.policy?.ok ? 'ok' : 'warn',
          label: status.policy?.ok ? 'Operational' : 'Limited',
          ts: status.policy?.lastOk ?? null,
        },
        {
          name: `${t('hs.instability')} · GDELT`,
          tone: status.gdelt?.ok ? 'ok' : 'warn',
          label: status.gdelt?.ok ? 'Operational' : 'Fallback',
          ts: status.gdelt?.lastOk ?? null,
        },
        {
          name: `${t('hs.economics')} · ${t('cp.wb')}`,
          tone: status.economics.ok ? 'ok' : 'down',
          label: status.economics.ok ? 'Operational' : 'Unavailable',
          ts: status.economics.lastOk,
        },
        {
          // Model id without its provider prefix (deepseek/…) so it fits the row.
          name: `${t('hs.ai')} · ${status.llm.model ? status.llm.model.split('/').pop() : 'OpenRouter'}`,
          tone: !status.llm.enabled ? 'off' : status.llm.ok ? 'ok' : 'warn',
          label: !status.llm.enabled ? 'Disabled' : status.llm.ok ? 'Operational' : 'Limited',
          ts: status.llm.lastOk,
        },
        ...(status.scoring
          ? ([
              {
                name: `${t('hs.hazards')} · ${t('hs.gdacs')}`,
                tone: status.scoring.gdacs?.ok ? 'ok' : 'warn',
                label: status.scoring.gdacs?.ok ? 'Operational' : 'Limited',
                ts: status.scoring.gdacs?.lastOk ?? null,
              },
              {
                name: `${t('hs.ucdp')} · UCDP`,
                tone: status.scoring.ucdp ? 'ok' : 'warn',
                label: status.scoring.ucdp ? 'Loaded' : 'Unavailable',
                ts: status.scoring.ucdp?.builtAt ?? null,
              },
              {
                name: `${t('hs.threat')} · ${status.scoring.methodVersion}`,
                tone: status.scoring.lastRun ? 'ok' : 'warn',
                label: status.scoring.lastRun ? 'Operational' : 'Starting',
                ts: status.scoring.lastRun,
              },
            ] as { name: string; tone: Tone; label: string; ts: number | null }[])
          : []),
      ]
    : [];

  // The headline reflects every row: "all live" only when none is degraded.
  // Switched-off sources (no key) are listed but don't count as degraded.
  let overall: Tone = 'warn';
  const degraded = rows.filter((r) => r.tone === 'warn' || r.tone === 'down').length;
  const live = rows.filter((r) => r.tone !== 'off').length;
  if (status) {
    const coreDown = !status.news.ok && !status.economics.ok;
    if (!status.updatedAt) overall = 'warn';
    else if (coreDown) overall = 'down';
    else if (degraded) overall = 'warn';
    else overall = 'ok';
  }
  const overallLabel =
    overall === 'ok'
      ? t('hs.allLive')
      : overall === 'down'
        ? t('hs.down')
        : status?.updatedAt
          ? t('hs.degraded', { n: degraded, total: live })
          : t('hs.checking');

  return (
    <div className="health" ref={ref}>
      <button
        className={`healthbtn ${overall}`}
        onClick={toggle}
        aria-expanded={open}
        title={overallLabel}
        aria-label={t('hs.aria', { label: overallLabel })}
      >
        {t('top.sources')}
      </button>
      {open && (
        <div className="healthpop" style={{ left }}>
          <div className="healthhd">
            <span>{overallLabel}</span>
            <button type="button" className="healthx" onClick={() => setOpen(false)} aria-label={t('ui.close')}>
              ✕
            </button>
          </div>
          {rows.map((r) => (
            <div className="healthrow" key={r.name}>
              <span className={`hdot ${r.tone}`} />
              <span className="healthname" title={r.name}>
                <span className="healthgrp">{r.name.split(' · ')[0]}</span>
                <span className="healthsrc">{r.name.split(' · ').slice(1).join(' · ')}</span>
              </span>
              <span className={`healthstate ${r.tone}`}>{st(r.label)}</span>
              <span className="healthago">{ago(r.ts)}</span>
            </div>
          ))}
          <div className="healthfoot">
            {t('hs.updated', { ago: ago(status?.updatedAt ?? null) })}
            {status?.refreshing ? ` · ${t('hs.refreshing')}` : ''}
          </div>
        </div>
      )}
    </div>
  );
}
