import { useEffect, useRef, useState } from 'react';
import * as api from '../services/api';
import { useLang } from '../i18n';

type Tone = 'ok' | 'warn' | 'down' | 'off';

function ago(ts: number | null): string {
  if (!ts) return '—';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/** Top-bar source-health indicator, reflecting the last real ingest cycle. */
export function HealthStatus() {
  const { t } = useLang();
  const [status, setStatus] = useState<api.StatusResponse | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const rows: { name: string; tone: Tone; label: string; ts: number | null }[] = status
    ? [
        {
          name: 'News · Publisher RSS',
          tone: status.publishers?.ok ? 'ok' : 'warn',
          label: status.publishers?.ok ? 'Operational' : 'Limited',
          ts: status.publishers?.lastOk ?? null,
        },
        {
          name: 'News · Google News',
          tone: status.news.ok ? 'ok' : 'down',
          label: status.news.ok ? 'Operational' : 'Unavailable',
          ts: status.news.lastOk,
        },
        {
          name: 'Policy · Legislative feeds',
          tone: status.policy?.ok ? 'ok' : 'warn',
          label: status.policy?.ok ? 'Operational' : 'Limited',
          ts: status.policy?.lastOk ?? null,
        },
        {
          name: 'Instability · GDELT',
          tone: status.gdelt?.ok ? 'ok' : 'warn',
          label: status.gdelt?.ok ? 'Operational' : 'Fallback',
          ts: status.gdelt?.lastOk ?? null,
        },
        {
          name: 'Economics · World Bank',
          tone: status.economics.ok ? 'ok' : 'down',
          label: status.economics.ok ? 'Operational' : 'Unavailable',
          ts: status.economics.lastOk,
        },
        {
          // Model id without its provider prefix (deepseek/…) so it fits the row.
          name: status.llm.model ? `AI Analysis · ${status.llm.model.split('/').pop()}` : 'AI Analysis · OpenRouter',
          tone: !status.llm.enabled ? 'off' : status.llm.ok ? 'ok' : 'warn',
          label: !status.llm.enabled ? 'Disabled' : status.llm.ok ? 'Operational' : 'Limited',
          ts: status.llm.lastOk,
        },
        ...(status.scoring
          ? ([
              {
                name: 'Hazards · GDACS alerts',
                tone: status.scoring.gdacs?.ok ? 'ok' : 'warn',
                label: status.scoring.gdacs?.ok ? 'Operational' : 'Limited',
                ts: status.scoring.gdacs?.lastOk ?? null,
              },
              {
                name: 'Conflict history · UCDP',
                tone: status.scoring.ucdp ? 'ok' : 'warn',
                label: status.scoring.ucdp ? 'Loaded' : 'Unavailable',
                ts: status.scoring.ucdp?.builtAt ?? null,
              },
              {
                name: `Threat score · ${status.scoring.methodVersion}`,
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
      ? 'All systems live'
      : overall === 'down'
        ? 'Sources down'
        : status?.updatedAt
          ? `${degraded} of ${live} sources degraded`
          : 'Checking…';

  return (
    <div className="health" ref={ref}>
      <button
        className={`healthbtn ${overall}`}
        onClick={() => setOpen((v) => !v)}
        title={overallLabel}
        aria-label={`Source health: ${overallLabel}`}
      >
        {t('top.sources')}
      </button>
      {open && (
        <div className="healthpop">
          <div className="healthhd">{overallLabel}</div>
          {rows.map((r) => (
            <div className="healthrow" key={r.name}>
              <span className={`hdot ${r.tone}`} />
              <span className="healthname" title={r.name}>
                <span className="healthgrp">{r.name.split(' · ')[0]}</span>
                <span className="healthsrc">{r.name.split(' · ').slice(1).join(' · ')}</span>
              </span>
              <span className={`healthstate ${r.tone}`}>{r.label}</span>
              <span className="healthago">{ago(r.ts)}</span>
            </div>
          ))}
          <div className="healthfoot">
            Updated {ago(status?.updatedAt ?? null)}
            {status?.refreshing ? ' · refreshing…' : ''}
          </div>
        </div>
      )}
    </div>
  );
}
