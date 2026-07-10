import { useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { COUNTRIES, SCORE_TIERS } from '../data/countries';
import { MONITORED, wfviTierKey } from '../data/monitored';
import { BRIEF } from '../data/uaeData';
import { OPP_ORDER, SECTIONS } from '../lib/constants';
import { actionDotHex, chartGeometry, toneCls } from '../lib/scoring';
import { WfviPanel } from './WfviPanel';

export function CountryView() {
  const { selected, section, setSection, oppCat, setOppCat, goGlobe } = useApp();
  const { statOverride, countryData, wfviFor } = useData();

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
  const badgeLabel = hasStatic ? SCORE_TIERS[c!.score].label : w ? `${w.alertLevel} flight risk` : 'Monitoring';
  const badgeSub = hasStatic ? 'News Relevance Score · 0–100' : 'WFVI · Wealth-Flight Vulnerability';

  const b = hasStatic ? BRIEF[selected] : undefined;

  // Prefer live per-country feeds when present, else the static fixtures.
  const cData = countryData(selected);
  const signalsList = cData?.signals.length ? cData.signals : (c?.signals ?? []);
  const intelList = cData?.intelligence.length ? cData.intelligence : (c?.intelligence ?? []);
  const agreementsList = cData?.agreements.length ? cData.agreements : (b?.agreements ?? []);

  return (
    <div className={`cview t-${tierClass}`}>
      <div className="cwrap">
        <button className="cback" onClick={goGlobe}>
          ← Globe
        </button>

        <div className="chead">
          <div className="cnamewrap">
            <div className="cnamerow">
              <span className="cname">{selected}</span>
              <span className="ccode">{code}</span>
            </div>
            <div className="cregion">{region}</div>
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

        <WfviPanel country={selected} />

        {b && (
          <>
            <div className="briefband">
              <div className="briefmain">
                <div className="briefk">UAE Intelligence Brief — Current Situation</div>
                <div className="briefsit">{b.situation}</div>
                <div className="briefactrow">
                  <div className="briefaction">
                    <span className="bad" style={{ background: actionDotHex(b.action) }} />
                    <span className="lbl">Suggested UAE Action</span> {b.action}
                  </div>
                  <div className="briefaction">
                    <span className="lbl">UAE Relevance</span> {b.relevanceLevel}
                  </div>
                </div>
              </div>
              <div className="briefmetrics">
                <div className="bmetric">
                  <span className="bmk">Risk Level</span>
                  <span className={`bmv ${toneCls('risk', b.risk)}`}>{b.risk}</span>
                </div>
                <div className="bmetric">
                  <span className="bmk">Deal Potential</span>
                  <span className={`bmv ${toneCls('deal', b.deal)}`}>{b.deal}</span>
                </div>
                <div className="bmetric">
                  <span className="bmk">Region</span>
                  <span className="bmv">{region}</span>
                </div>
              </div>
            </div>

            <div className="relnav">
              <div className="relnav-grid">
                <div>
                  <div className="rnk">Trade Relationship</div>
                  <div className="rnv">{b.trade}</div>
                </div>
                <div>
                  <div className="rnk">Investment Potential</div>
                  <div className="rnv">{b.investment}</div>
                </div>
                <div>
                  <div className="rnk">UAE Relevance</div>
                  <div className="rnv">{b.relevance}</div>
                </div>
              </div>
            </div>
          </>
        )}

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
              {s.label}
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
                  {cat}
                </button>
              ))}
            </div>
            <div className="sechd">{oppCat} · Top 20</div>
            <div className="secsub">Highest-conviction targets in {selected}</div>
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
            <div className="opnote">Showing 5 of 20 ranked entries · full list in dossier</div>
          </div>
        )}

        {activeSection === 'signals' && (
          <div className="section">
            <div className="sechd">Live Market Signals</div>
            <div className="secsub">Real-time capital, corporate and wealth-movement events</div>
            {signalsList.length ? (
              <div className="feed">
                {signalsList.map((s, i) => (
                  <div className="fcard" key={s.title + i}>
                    <span className="fdate">{s.date}</span>
                    <div className="fmain">
                      <div className="ftoprow">
                        <span className="ftag">{s.type}</span>
                      </div>
                      <div className="ftitle">{s.title}</div>
                      <div className="fdetail">{s.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="secempty">
                No market signals in the current window — see the Wealth-Flight panel above for the
                live WFVI read.
              </div>
            )}
          </div>
        )}

        {activeSection === 'intel' && (
          <div className="section">
            <div className="sechd">Financial Centre Intelligence</div>
            <div className="secsub">Regulatory, tax and policy developments shaping the centre</div>
            {intelList.length ? (
              <div className="feed">
                {intelList.map((s, i) => (
                  <div className="fcard" key={s.title + i}>
                    <span className="fdate">{s.date}</span>
                    <div className="fmain">
                      <div className="ftoprow">
                        <span className="ftag">{s.category}</span>
                      </div>
                      <div className="ftitle">{s.title}</div>
                      <div className="fdetail">{s.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="secempty">
                No regulatory items in the current window — the classified policy signals appear in the
                Wealth-Flight panel above.
              </div>
            )}
          </div>
        )}

        {hasStatic && activeSection === 'snapshot' && (
          <SnapshotSection
            country={c!}
            sectors={b?.sectors ?? []}
            countryName={selected}
            statOverride={statOverride}
          />
        )}

        {hasStatic && activeSection === 'relationships' && (
          <div className="section">
            <div className="sechd">Relationship Intelligence</div>
            <div className="secsub">Engagement history and recommended next moves</div>
            <div className="statusband">
              <span className="sbdot" />
              <span className="sbl">Engagement Status</span>
              <span className="sbv">{c!.relationships.status}</span>
            </div>
            <div className="relgrid">
              <RelBlock title="Existing Relationships" items={c!.relationships.relationships} />
              <RelBlock title="Previous Chairman Visits" items={c!.relationships.visits} />
              <RelBlock title="Previous Meetings" items={c!.relationships.meetings} />
              <RelBlock title="MOUs Signed" items={c!.relationships.mous} />
              <div className="recblock">
                <div className="relhd">Recommended Next Engagements</div>
                <div className="recgrid">
                  {c!.relationships.recommended.map((r, i) => (
                    <div className="reccard" key={r.name + i}>
                      <div className="rectag">
                        <span className="tdotr" />
                        Recommended
                      </div>
                      <div className="recn">{r.name}</div>
                      <div className="recd">{r.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="recblock">
                <div className="relhd">Recent Agreements &amp; Diplomatic Activity</div>
                <div style={{ marginTop: 4 }}>
                  {agreementsList.map((a, i) => (
                    <div className="agree" key={a.text + i}>
                      <span className="agreed">{a.date}</span>
                      <span className="agreet">{a.text}</span>
                    </div>
                  ))}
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
  return (
    <div className="relblock">
      <div className="relhd">{title}</div>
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

function SnapshotSection({
  country,
  sectors,
  countryName,
  statOverride,
}: {
  country: (typeof COUNTRIES)[string];
  sectors: { k: string; v: string; note: string }[];
  countryName: string;
  statOverride: (country: string, key: string) => string | undefined;
}) {
  const ch = chartGeometry(country.snapshot.chart);
  return (
    <div className="section">
      <div className="sechd">Market Snapshot</div>
      <div className="secsub">Headline indicators and wealth concentration</div>
      <div className="stats">
        {country.snapshot.stats.map((st) => (
          <div className="stat" key={st.k}>
            <div className="statk">{st.k}</div>
            <div className="statv">{statOverride(countryName, st.k) ?? st.v}</div>
          </div>
        ))}
        <div className="chartcard">
          <div className="chartlabel">{country.snapshot.chartLabel}</div>
          <svg className="chart" viewBox="0 0 600 168" preserveAspectRatio="xMidYMid meet">
            {ch.gridlines.map((g, i) => (
              <line className="gridline" key={i} x1="8" x2="592" y1={g.y} y2={g.y} />
            ))}
            <polyline className="cline" points={ch.points} />
            <circle className="cdot" cx={ch.dotStart.x} cy={ch.dotStart.y} r="3.6" />
            <circle className="cdot" cx={ch.dotEnd.x} cy={ch.dotEnd.y} r="3.6" />
          </svg>
          <div className="chartfoot">
            <span>12 MONTHS AGO</span>
            <span>NOW</span>
          </div>
        </div>
      </div>
      <div className="sectorwrap">
        <div className="sechd">Key Sectors · UAE Interest</div>
        <div className="secsub">
          Energy, AI, logistics, tourism, real estate, defense, finance and food security
        </div>
        <div className="sectorgrid">
          {sectors.map((s) => (
            <div className="sectorcard" key={s.k}>
              <div className="sectk">
                <span className={`sectdot ${s.v}`} />
                {s.k}
                <span className="sectv">{s.v}</span>
              </div>
              <div className="sectn">{s.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
