import { useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { COUNTRIES, SCORE_TIERS } from '../data/countries';
import { MONITORED, wfviTierKey } from '../data/monitored';
import { BRIEF } from '../data/uaeData';
import { OPP_ORDER, SECTIONS } from '../lib/constants';
import { useLang } from '../i18n';
import { useCountryName, useTerm } from '../lib/terms';
import { WfviPanel } from './WfviPanel';

/** "Dec 2026" (server month labels) in the UI language. */
function monthName(s: string, lang: string): string {
  const d = new Date(`1 ${s} UTC`);
  if (lang !== 'de' || !/^[A-Z][a-z]{2} \d{4}$/.test(s) || Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString('de-DE', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}
/** "Finance · via Reuters": the sector and "via" are ours, the publisher is a name. */
function feedDetail(s: string, T: (s: string) => string, t: (k: 'nm.via', v: { p: string }) => string): string {
  return s
    .split(' · ')
    .map((p) => (p.startsWith('via ') ? t('nm.via', { p: p.slice(4) }) : T(p)))
    .join(' · ');
}

export function CountryView() {
  const { selected, section, setSection, oppCat, setOppCat, goGlobe } = useApp();
  const { statOverride, countryData, wfviFor } = useData();
  const T = useTerm();
  const country = useCountryName();
  const { t, lang } = useLang();

  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState({ left: 0, width: 0 });

  // A country is openable if it has a static dossier OR the backend monitors it.
  const c = selected ? COUNTRIES[selected] : undefined;
  const meta = selected ? MONITORED[selected] : undefined;
  const hasStatic = !!c;

  // Static countries get the full section set; monitored-only ones show the
  // live dossier feeds (Signals + Intelligence) alongside the WFVI panel.
  const sections = hasStatic
    ? SECTIONS
    : SECTIONS.filter((s) => s.key === 'signals' || s.key === 'intel');
  const activeSection = sections.some((s) => s.key === section) ? section : (sections[0]?.key ?? 'signals');
  const activeIdx = sections.findIndex((s) => s.key === activeSection);

  useLayoutEffect(() => {
    const measure = () => {
      const el = pillRefs.current[activeIdx];
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeIdx, selected]);

  if (!selected || (!c && !meta)) return null;

  const w = wfviFor(selected);

  // Header + badge fields fall back to backend/monitored data when there's no
  // static fixture.
  const code = c?.code ?? meta?.code ?? '';
  const region = c?.region ?? meta?.region ?? '';
  const tagline = c?.tagline ?? meta?.tagline ?? '';
  const tierClass = hasStatic ? c!.score : w ? wfviTierKey(w.wfvi) : 'yellow';
  const badgeNum = hasStatic ? c!.value : (w?.wfvi ?? '—');
  const badgeLabel = hasStatic ? T(SCORE_TIERS[c!.score].label) : w ? (lang === 'de' ? `${T('flight risk')}: ${T(w.alertLevel).toLowerCase()}` : `${w.alertLevel} flight risk`) : T('Monitoring');
  const badgeSub = T(hasStatic ? 'News Relevance Score · 0–100' : 'WFVI · Wealth-Flight Vulnerability');

  const b = hasStatic ? BRIEF[selected] : undefined;

  // Live per-country feeds only; with none, each section shows an empty state
  // (the old invented sample items were removed).
  const cData = countryData(selected);
  const signalsList = cData?.signals ?? [];
  const intelList = cData?.intelligence ?? [];
  const agreementsList = cData?.agreements ?? [];

  return (
    <div className={`cview t-${tierClass}`}>
      <div className="cwrap">
        <button className="cback" onClick={goGlobe}>
          {T('← Back')}
        </button>

        <div className="chead">
          <div className="cnamewrap">
            <div className="cnamerow">
              <span className="cname">{country(selected)}</span>
              <span className="ccode">{code}</span>
            </div>
            <div className="cregion">{T(region)}</div>
            <div className="ctag">{tagline}</div>
          </div>
          <div className="cbadge">
            <div>
              <div className="cbnum">{badgeNum}</div>
            </div>
            <div>
              <div className="cblbl">{badgeLabel}</div>
              <div className="cbsub">{badgeSub}</div>
            </div>
          </div>
        </div>

        {lang === 'de' && hasStatic && <div className="opnote">{t('cv.enOnly')}</div>}

        <WfviPanel country={selected} />

        <div className="pillbar">
          <div className="pthumb" style={{ left: thumb.left, width: thumb.width }} />
          {sections.map((s, i) => (
            <button
              key={s.key}
              className={`pill ${activeSection === s.key ? 'on' : ''}`}
              ref={(el) => {
                pillRefs.current[i] = el;
              }}
              onClick={() => setSection(s.key)}
            >
              {T(s.label)}
            </button>
          ))}
        </div>

        {hasStatic && activeSection === 'opportunities' && (
          <div className="section">
            <div className="chips">
              {OPP_ORDER.map((cat) => (
                <button
                  key={cat}
                  className={`chip ${oppCat === cat ? 'on' : ''}`}
                  onClick={() => setOppCat(cat)}
                >
                  {T(cat)}
                </button>
              ))}
            </div>
            <div className="sechd">{T(oppCat)} · Top 20</div>
            <div className="secsub">{T('Highest-conviction targets in')} {country(selected)}</div>
            <div className="opplist">
              {(c!.opportunities[oppCat] || []).slice(0, 5).map((o, i) => (
                <div className="ocard" key={o.name + i}>
                  <span className="ocnum">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <div className="ocn">{o.name}</div>
                    <div className="ocd">{o.detail}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="opnote">{T('Showing 5 of 20 ranked entries · full list in dossier')}</div>
          </div>
        )}

        {activeSection === 'signals' && (
          <div className="section">
            <div className="sechd">{T('Live Market Signals')}</div>
            <div className="secsub">{T('Real-time capital, corporate and wealth-movement events')}</div>
            {signalsList.length ? (
              <div className="feed">
                {signalsList.map((s, i) => (
                  <div className="fcard" key={s.title + i}>
                    <span className="fdate">{monthName(s.date, lang)}</span>
                    <div className="fmain">
                      <div className="ftoprow">
                        <span className="ftag">{T(s.type)}</span>
                      </div>
                      <div className="ftitle">{s.title}</div>
                      <div className="fdetail">{feedDetail(s.detail, T, t)}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="secempty">
                {T('No market signals in the current window — see the Wealth-Flight panel above for the live WFVI read.')}
              </div>
            )}
          </div>
        )}

        {activeSection === 'intel' && (
          <div className="section">
            <div className="sechd">{T('Financial Centre Intelligence')}</div>
            <div className="secsub">{T('Regulatory, tax and policy developments shaping the centre')}</div>
            {intelList.length ? (
              <div className="feed">
                {intelList.map((s, i) => (
                  <div className="fcard" key={s.title + i}>
                    <span className="fdate">{monthName(s.date, lang)}</span>
                    <div className="fmain">
                      <div className="ftoprow">
                        <span className="ftag">{T(s.category)}</span>
                      </div>
                      <div className="ftitle">{s.title}</div>
                      <div className="fdetail">{feedDetail(s.detail, T, t)}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="secempty">
                {T('No regulatory items in the current window — the classified policy signals appear in the Wealth-Flight panel above.')}
              </div>
            )}
          </div>
        )}

        {hasStatic && activeSection === 'snapshot' && (
          <SnapshotSection
            sectors={b?.sectors ?? []}
            countryName={selected}
            statOverride={statOverride}
          />
        )}

        {hasStatic && activeSection === 'relationships' && (
          <div className="section">
            <div className="sechd">{T('Relationship Intelligence')}</div>
            <div className="secsub">{T('Engagement history and recommended next moves')}</div>
            <div className="statusband">
              <span className="sbdot" />
              <span className="sbl">{T('Engagement Status')}</span>
              <span className="sbv">{T(c!.relationships.status)}</span>
            </div>
            <div className="relgrid">
              <RelBlock title="Existing Relationships" items={c!.relationships.relationships} />
              <RelBlock title="Previous Chairman Visits" items={c!.relationships.visits} />
              <RelBlock title="Previous Meetings" items={c!.relationships.meetings} />
              <RelBlock title="MOUs Signed" items={c!.relationships.mous} />
              <div className="recblock">
                <div className="relhd">{T('Recommended Next Engagements')}</div>
                <div className="recgrid">
                  {c!.relationships.recommended.map((r, i) => (
                    <div className="reccard" key={r.name + i}>
                      <div className="rectag">
                        <span className="tdotr" />
                        {T('Recommended')}
                      </div>
                      <div className="recn">{r.name}</div>
                      <div className="recd">{r.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="recblock">
                <div className="relhd">{T('Recent Agreements & Diplomatic Activity')}</div>
                <div style={{ marginTop: 4 }}>
                  {agreementsList.length ? (
                    agreementsList.map((a, i) => (
                      <div className="agree" key={a.text + i}>
                        <span className="agreed">{monthName(a.date, lang)}</span>
                        <span className="agreet">{a.text}</span>
                      </div>
                    ))
                  ) : (
                    <div className="secempty">{T('No agreements reported in the current news window.')}</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RelBlock({
  title,
  items,
}: {
  title: string;
  items: { name: string; detail: string }[];
}) {
  const T = useTerm();
  return (
    <div className="relblock">
      <div className="relhd">{T(title)}</div>
      {items.map((r, i) => (
        <div className="relitem" key={r.name + i}>
          <span className="reldot" />
          <div>
            <div className="reln">{r.name}</div>
            <div className="reld">{r.detail}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// World Bank indicators fetched live by the server (server/src/providers/worldbank.ts).
// No hand-typed fallback: a missing value shows a dash, not a stale guess.
const WB_STATS = ['GDP', 'GDP Growth', 'FDI Inflow'] as const;

function SnapshotSection({
  sectors,
  countryName,
  statOverride,
}: {
  sectors: { k: string; v: string; note: string }[];
  countryName: string;
  statOverride: (country: string, key: string) => string | undefined;
}) {
  const { t, lang } = useLang();
  const T = useTerm();
  // The server sends these as English text: "$552B", "+4.0%".
  const local = (v?: string) => {
    if (!v || lang !== 'de') return v;
    const m = v.match(/^(-?)\$([\d.,]+)([TBMK]?)$/);
    if (m) {
      const unit = { T: ' Bio.', B: ' Mrd.', M: ' Mio.', K: ' Tsd.', '': '' }[m[3]];
      return `${m[1]}${m[2].replace('.', ',')}${unit} $`;
    }
    return v.replace('.', ',').replace(/%$/, ' %');
  };
  return (
    <div className="section">
      <div className="sechd">{T('Market Snapshot')}</div>
      <div className="secsub">{t('cv.snapSub')}</div>
      <div className="stats">
        {WB_STATS.map((k) => {
          const year = statOverride(countryName, `${k} year`);
          return (
            <div className="stat" key={k}>
              <div className="statk">{T(k)}</div>
              <div className="statv">{local(statOverride(countryName, k)) ?? '—'}</div>
              <div className="statk">{year ? t('cv.wbYear', { year }) : t('cv.wb')}</div>
            </div>
          );
        })}
      </div>
      <div className="sectorwrap">
        <div className="sechd">{T('Key Sectors')}</div>
        <div className="secsub">
          {T('Energy, AI, logistics, tourism, real estate, defense, finance and food security')}
        </div>
        <div className="secsub">{t('cv.illustrative')}</div>
        <div className="sectorgrid">
          {sectors.map((s) => (
            <div className="sectorcard" key={s.k}>
              <div className="sectk">
                <span className={`sectdot ${s.v}`} />
                {T(s.k)}
                <span className="sectv">{T(s.v)}</span>
              </div>
              <div className="sectn">{s.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
