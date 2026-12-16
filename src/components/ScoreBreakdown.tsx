// The country threat score, broken down: one stacked bar of the parts that
// add up to the score (ceasefire reporting subtracts), structural risk as two
// key figures, a row per part that moved the score (its reports behind a
// toggle), the quiet parts folded into one line, the UCDP war floor as a
// callout when it applies, and how confident the reading is.
// Method threat-v2. Server `lines` / `noteMsgs` are translated; the English
// `detail` / `source` / `notes` are the fallback.
import { useId, useState } from 'react';
import { useLang, type StringKey } from '../i18n';
import { THREAT_COLORS, type ScoreMsg, type Threat, type ThreatBreakdown } from '../services/world';
import { SourceLink } from './SourceLink';

type Channel = ThreatBreakdown['channels'][number];
type PartKey = Channel['key'] | 'base';

/** One colour per part, shared by the stacked bar, legend and rows. */
const PART_COLOR: Record<PartKey, string> = {
  base: '#7f8db0',
  conflict: '#e0634c',
  recent: '#f29a62',
  hazard: '#d8b04f',
  unrest: '#ad8ed6',
  news: '#6fa3e0',
  deesc: '#5fb38a',
  floor: '#b8433a',
};
const STACK_ORDER: Channel['key'][] = ['conflict', 'recent', 'hazard', 'unrest', 'news', 'floor'];

/** The same 0–100 stability reading the server shows (World Bank WGI political stability). */
const stabilityOf = (pv: number) => Math.round(100 * Math.max(0, Math.min(1, (0.6 - pv) / 2.8)));

export function ScoreBreakdown({ t }: { t: Threat & { breakdown: ThreatBreakdown } }) {
  const { t: tr, tm, num, lang } = useLang();
  const b = t.breakdown;
  const [notesOpen, setNotesOpen] = useState(false);
  const notesId = useId();
  const color = THREAT_COLORS[t.level];

  const live = b.channels.reduce((a, c) => a + c.points, 0);
  const name = (k: Channel['key']) => tr(`sc.ch.${k}` as StringKey);
  const short = (k: PartKey) => tr(`sc.s.${k}` as StringKey);
  const signed = (n: number) => (n > 0 ? `+${num(n, 0)}` : n < 0 ? `−${num(-n, 0)}` : '0');

  /** Translated lines joined, or the English fallback. */
  const render = (lines: ScoreMsg[] | undefined, fallback: string, ch?: string) => {
    if (lines?.length) {
      const out = lines.map((m) => tm(m, ch));
      if (out.every((s): s is string => s != null)) return out.join(' · ');
    }
    // Older servers send English only: translate the common whole sentences.
    const legacy = legacyMsgs(fallback);
    if (legacy) {
      const out = legacy.map((m) => tm(m, ch));
      if (out.every((s): s is string => s != null)) return out.join(' · ');
    }
    return fallback.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => fmtDate(d, lang, true));
  };

  // ---- the stacked bar: structural + positive parts, deesc as a hatched notch.
  const floorCh = b.channels.find((c) => c.key === 'floor');
  const deesc = b.channels.find((c) => c.key === 'deesc');
  const neg = Math.max(0, -(deesc?.points ?? 0));
  const segs: { key: PartKey; pts: number }[] = [
    { key: 'base' as PartKey, pts: b.baseline.points },
    ...STACK_ORDER.map((k) => ({ key: k as PartKey, pts: b.channels.find((c) => c.key === k)?.points ?? 0 })),
  ].filter((s) => s.pts > 0);
  const posSum = segs.reduce((a, s) => a + s.pts, 0);
  const scale = Math.max(100, posSum);
  const pct = (n: number) => `${(100 * n) / scale}%`;
  const stackLabel = tr('sc.stackLabel', {
    score: t.score,
    parts: [...segs.map((s) => `${short(s.key)} ${signed(s.pts)}`), ...(neg ? [`${short('deesc')} ${signed(-neg)}`] : [])].join(', '),
  });

  // ---- parts: rows for the ones that moved the score, one line for the rest.
  const rows = b.channels.filter((c) => c.key !== 'floor' && (c.points !== 0 || (c.value != null && c.evidence.length > 0)));
  const quiet = b.channels.filter((c) => c.key !== 'floor' && c.value != null && c.points === 0 && c.evidence.length === 0);
  const unknown = b.channels.filter((c) => c.key !== 'floor' && c.value == null && c.points === 0);
  const list = (cs: Channel[]) => {
    const names = cs.map((c) => (lang === 'de' ? name(c.key) : name(c.key).toLowerCase()));
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} ${tr('sc.and')} ${names[names.length - 1]}` : names[0];
  };

  // ---- structural figures.
  const st = b.baseline.stability;
  const rv = b.baseline.recent;
  const perMonth = rv ? rv.perMonth : b.baseline.conflict ? b.baseline.conflict.deathsPerYear / 12 : null;
  const baseSource = render(b.baseline.lines, b.baseline.source);

  // ---- floor callout (only when the floor applies).
  const floorOn = floorCh && (floorCh.reading === 'ucdp war' || floorCh.reading === 'ucdp active') && floorCh.value;
  const floorNote =
    floorCh && !floorOn && (floorCh.lines?.some((m) => m.k === 'floorNoAttack') || /^UCDP shows/.test(floorCh.detail))
      ? render(floorCh.lines, floorCh.detail, 'floor')
      : null;

  const notes = b.confidence.noteMsgs?.length
    ? b.confidence.noteMsgs.map((m, i) => tm(m) ?? b.confidence.notes[i] ?? m.k)
    : b.confidence.notes.map((n) => {
        const m = legacyMsg(n);
        return (m && tm(m)) ?? n;
      });
  const confLabel = tr(`sc.conf.${b.confidence.label}` as StringKey);
  const time = new Date(b.asOf).toLocaleTimeString(lang === 'de' ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="sb">
      {/* Hero: score, level, confidence and the parts as one bar. */}
      <div className="sb-hero">
        <div className="sb-hero-top">
          <span className="sb-score" style={{ color }}>
            {t.score}
          </span>
          <span className="sb-lvl" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color, borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }}>
            {tr(`lvl.${t.level}` as StringKey)}
          </span>
          {notes.length > 0 ? (
            <button
              type="button"
              className={`sb-conf c-${b.confidence.label.toLowerCase()}`}
              aria-expanded={notesOpen}
              aria-controls={notesId}
              onClick={() => setNotesOpen((o) => !o)}
              title={notes.join(' · ')}
            >
              <span className="sb-conf-dot" />
              {tr('sc.confShort', { label: confLabel })}
              <span className="sb-caret" aria-hidden>
                {notesOpen ? '▴' : '▾'}
              </span>
            </button>
          ) : (
            <span className={`sb-conf c-${b.confidence.label.toLowerCase()}`}>
              <span className="sb-conf-dot" />
              {tr('sc.confShort', { label: confLabel })}
            </span>
          )}
        </div>
        {notesOpen && notes.length > 0 && (
          <ul className="sb-notes" id={notesId}>
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}

        <div className="sb-stack" role="img" aria-label={stackLabel}>
          {segs.map((s) => (
            <span
              key={s.key}
              className={`sb-seg k-${s.key}`}
              style={{ width: pct(s.pts), background: PART_COLOR[s.key] }}
              title={`${short(s.key)} ${signed(s.pts)}`}
            />
          ))}
          {neg > 0 && (
            <span
              className="sb-seg sb-neg"
              style={{ left: pct(posSum - neg), width: pct(neg) }}
              title={`${short('deesc')} ${signed(-neg)}`}
            />
          )}
          <span className="sb-mark" style={{ left: pct(t.score) }} />
        </div>
        <ul className="sb-legend" aria-hidden>
          {segs.map((s) => (
            <li key={s.key}>
              <span className={`sb-sw k-${s.key}`} style={{ background: PART_COLOR[s.key] }} />
              {short(s.key)} <b>{signed(s.pts)}</b>
            </li>
          ))}
          {neg > 0 && (
            <li>
              <span className="sb-sw neg" />
              {short('deesc')} <b>{signed(-neg)}</b>
            </li>
          )}
        </ul>
        <div className="sb-sum">
          {tr('sc.sum', { score: t.score, b: b.baseline.points, sign: live < 0 ? '−' : '+', l: Math.abs(live) })}
        </div>
      </div>

      {/* War floor callout. */}
      {floorOn && floorCh && (
        <div className="sb-floor" title={render(floorCh.lines, floorCh.detail, 'floor')}>
          <span className="sb-floor-ic" aria-hidden>
            ▲
          </span>
          <div>
            <div className="sb-floor-t">
              {tr(floorCh.reading === 'ucdp war' ? 'sc.floorTitle' : 'sc.floorTitleActive', { floor: num(floorCh.value!, 0) })}
              <span className="sb-floor-s">
                {floorCh.points > 0 ? tr('sc.floorLifted', { pts: num(floorCh.points, 0) }) : tr('sc.floorReached')}
              </span>
            </div>
            <div className="sb-line">{render(floorCh.lines?.filter((m) => m.k === 'floorWar' || m.k === 'floorWarQuiet' || m.k === 'floorActive'), floorCh.detail.replace(/;.*$/, ''), 'floor')}</div>
          </div>
        </div>
      )}

      {/* Structural risk: two key figures. */}
      <div className="sb-part">
        <div className="sb-part-hd">
          <span className="sb-sw" style={{ background: PART_COLOR.base }} />
          <span className="sb-name">{tr('sc.baseline')}</span>
          <span className="sb-pts">{signed(b.baseline.points)}</span>
        </div>
        <div className="sb-figs" title={baseSource}>
          <div className="sb-fig">
            <span className="sb-fig-k">{tr('sc.stability')}</span>
            <span className="sb-fig-v">
              {st ? num(stabilityOf(st.pv), 0) : '—'}
              <small>/100</small>
            </span>
            <span className="sb-fig-n">{st ? tr('sc.stabilityNote', { year: st.year }) : tr('sc.stabilityEst')}</span>
          </div>
          <div className="sb-fig">
            <span className="sb-fig-k">{tr('sc.deaths')}</span>
            <span className="sb-fig-v">{perMonth == null ? '—' : `≈ ${num(Math.round(perMonth), 0)}`}</span>
            <span className="sb-fig-n">
              {rv ? tr('sc.deathsNote', { from: fmtDate(rv.from, lang), to: fmtDate(rv.to, lang) }) : b.baseline.conflict ? tr('sc.deathsYearly') : tr('sc.unknownShort')}
            </span>
          </div>
        </div>
      </div>

      {rows.length > 0 && <div className="sb-sub">{tr('sc.thisWeek')}</div>}
      {rows.map((c) => (
        <Part key={c.key} c={c} color={PART_COLOR[c.key]} title={name(c.key)} detail={render(c.lines, tidy(c.detail), c.key)} pts={signed(c.points)} />
      ))}

      {(floorNote || quiet.length > 0 || unknown.length > 0) && (
        <div className="sb-muted">
          {floorNote && <div>{floorNote}</div>}
          {quiet.length > 0 && <div>{tr('sc.quietLine', { list: list(quiet) })}</div>}
          {unknown.length > 0 && (
            <div title={unknown.map((c) => `${name(c.key)}: ${render(c.lines, c.detail, c.key)}`).join('\n')}>
              {tr('sc.unknownLine', { list: list(unknown) })}
              {unknown.length === 1 && ` (${render(unknown[0].lines, unknown[0].detail, unknown[0].key)})`}
            </div>
          )}
        </div>
      )}

      <div className="sb-asof">{tr('sc.asof', { time, v: b.methodVersion })}</div>
    </div>
  );
}

function Part({ c, color, title, detail, pts }: { c: Channel; color: string; title: string; detail: string; pts: string }) {
  const { t: tr, ago } = useLang();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const reading = readingKey(c);
  const n = c.evidence.length;
  return (
    <div className={`sb-part${c.points < 0 ? ' is-neg' : ''}`}>
      <div className="sb-part-hd">
        <span className={`sb-sw${c.points < 0 ? ' neg' : ''}`} style={c.points < 0 ? undefined : { background: color }} />
        <span className="sb-name">{title}</span>
        {reading && <span className="sb-chip">{tr(reading)}</span>}
        <span className={`sb-pts${c.points < 0 ? ' neg' : ''}`}>{pts}</span>
      </div>
      <div className="sb-line">{detail}</div>
      {n > 0 && (
        <>
          <button type="button" className="sb-more" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
            <span aria-hidden>{open ? '▾' : '▸'}</span> {open ? tr('sc.hideN') : n === 1 ? tr('sc.show1') : tr('sc.showN', { n })}
          </button>
          {open && (
            <ul className="sb-ev" id={listId}>
              {c.evidence.map((e) => (
                <li key={e.title + e.ts}>
                  <span className={`sb-sev s${e.severity}`} title={tr('sc.sev', { n: e.severity })} aria-label={tr('sc.sev', { n: e.severity })} />
                  <span className="sb-ev-body">
                    {e.url ? (
                      <SourceLink className="sb-ev-t" to={{ url: e.url, title: e.title, source: e.source, publishedMs: e.ts }}>
                        {e.title}
                      </SourceLink>
                    ) : (
                      <span className="sb-ev-t">{e.title}</span>
                    )}
                    <span className="sb-ev-m">
                      {e.source} · {ago(e.ts)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** Reading chip: what each part's reading means for that part. */
function readingKey(c: Channel): StringKey | null {
  if (c.value == null) return 'sc.r.unknown';
  if (c.points === 0 && c.reading === 'quiet') return null;
  if (c.key === 'recent') return c.reading === 'escalation' ? 'sc.r.recent' : null;
  if (c.key === 'deesc') return c.points < 0 ? 'sc.r.ceasefire' : null;
  if (c.reading === 'escalation') return c.key === 'news' ? 'sc.r.above' : 'sc.r.escalation';
  return `sc.r.${c.reading}` as StringKey;
}

/** Known English sentences from servers without `lines` / `noteMsgs`, as messages. */
const LEGACY: [RegExp, (m: RegExpMatchArray) => ScoreMsg][] = [
  [/^(\d+) of 14 days of news history$/, (m) => ({ k: 'history', v: { have: +m[1] } })],
  [/^one source type \((.+)\)$/, (m) => ({ k: 'oneType', v: { type: m[1] } })],
  [/^no sources yet$/, () => ({ k: 'noSources' })],
  [/^news not fetched yet$/, () => ({ k: 'notFetched' })],
  [/^news more than 3 h old$/, () => ({ k: 'stale' })],
  [/^(\d+) part\(s\) unknown$/, (m) => ({ k: 'partsUnknown', v: { n: +m[1] } })],
  [/^no World Bank stability figure \(median used\)$/, () => ({ k: 'noWgi' })],
  [/^no recent UCDP window \(annual history used\)$/, () => ({ k: 'noUcdpWindow' })],
  [/^Too little coverage to tell \((\d+) stor(?:y|ies) in 7 days\)$/, (m) => ({ k: 'unknown', v: { n: +m[1] } })],
  [/^Needs (\d+) days of history \(has (\d+)\)$/, (m) => ({ k: 'newsNeeds', v: { need: +m[1], have: +m[2] } })],
  [/^Weighted fighting reports in the last 24 h: ([\d.]+)$/, (m) => ({ k: 'recent', v: { v: +m[1] } })],
  [/^(\d+) stor(?:y|ies) of ceasefires or talks in 7 days$/, (m) => ({ k: 'deesc', v: { n: +m[1] } })],
  [/^No ceasefire or truce reporting in 7 days$/, () => ({ k: 'deescNone' })],
  [/^No UCDP war floor$/, () => ({ k: 'floorNone' })],
];
const toNum = (s: string) => +s.replace(/,/g, '');
function legacyMsg(s: string): ScoreMsg | null {
  for (const [re, f] of LEGACY) {
    const m = s.match(re);
    if (m) return f(m);
  }
  return null;
}
/** Whole sentences, plus the compound fighting / hazard / unrest / floor details. */
function legacyMsgs(s: string): ScoreMsg[] | null {
  const one = legacyMsg(s);
  if (one) return [one];
  let m = s.match(
    /^(\d+) stor(?:y|ies) of fighting in 7 days \((\d+) direct attacks(?:, (\d+) as the attacker)?\)(?:; ×([\d.]+) until UCDP verifies violence here)?( \(scaled to keep the total at 100\))?(?: \(scaled to stop at (\d+):[^)]*\))?$/,
  );
  if (m) {
    const out: ScoreMsg[] = [+m[1] ? { k: 'fight', v: { n: +m[1], attacks: +m[2] } } : { k: 'quiet' }];
    if (m[3]) out.push({ k: 'fightAttacker', v: { n: +m[3] } });
    if (m[4] && +m[1]) out.push({ k: 'fightCorrob', v: { x: +m[4] } });
    if (m[5]) out.push({ k: 'fightCapped' });
    if (m[6]) out.push({ k: 'fightGated', v: { cap: +m[6] } });
    return out;
  }
  m = s.match(/^(\d+) (incidents?|stor(?:y|ies)) in 7 days, (\d+)% of weighted coverage(?:; last 24 h ([\d.]+) vs usual ([\d.]+))?(?:; GDACS (\S+) alert: (\S+) ?(.*))?$/);
  if (m) {
    const out: ScoreMsg[] = [{ k: m[2].startsWith('incident') ? 'hazard' : 'unrest', v: { n: +m[1], pct: +m[3] } }];
    if (m[4]) out.push({ k: 'vsUsual', v: { today: +m[4], usual: +m[5] } });
    if (m[6]) out.push({ k: 'gdacs', v: { level: m[6], type: m[7], name: m[8] ?? '' } });
    return out;
  }
  m = s.match(/^UCDP war: ≈ ([\d,]+) state-based deaths\/yr \((\S+) – (\S+)\) and (\d+) direct-attack reports? this week → at least (\d+)$/);
  if (m) return [{ k: 'floorWar', v: { deaths: toNum(m[1]), from: m[2], to: m[3], attacks: +m[4], floor: +m[5] } }];
  m = s.match(/^UCDP active conflict: ≈ ([\d,]+) deaths\/yr in the country and a direct attack this week → at least (\d+)$/);
  if (m) return [{ k: 'floorActive', v: { deaths: toNum(m[1]), floor: +m[2] } }];
  return null;
}

/** The English fallback without the internal "weighted volume" figure. */
const tidy = (s: string) => s.replace(/, weighted volume [\d.]+/, '');

function fmtDate(d: string, lang: string, year = false) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  });
}
