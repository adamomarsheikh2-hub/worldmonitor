import { useApp } from '../state/AppContext';
import { COUNTRIES, SCORE_TIERS } from '../data/countries';
import { HIGH_IMPACT } from '../data/uaeData';
import { actClass, levelScore, tierFromScore, tintHex } from '../lib/scoring';

export function NewsModal() {
  const {
    newsId,
    closeNews,
    saved,
    prio,
    toggleSave,
    togglePrio,
    openCountryFromNews,
  } = useApp();

  if (!newsId) return null;
  const n = HIGH_IMPACT.find((x) => x.id === newsId);
  if (!n) return null;

  const tier = tierFromScore(n.score);
  const isSaved = !!saved[n.id];
  const isPrio = !!prio[n.id];

  const related = n.related.map((name) => ({
    name,
    sub: COUNTRIES[name] ? SCORE_TIERS[COUNTRIES[name].score].label : 'Tracked',
    profiled: !!COUNTRIES[name],
  }));

  return (
    <div className="scrim" onClick={closeNews}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className={`mhead t-${tier}`}>
          <button className="mclose" onClick={closeNews}>
            ✕
          </button>
          <div className="mtop">
            <span className="mcat">{n.category}</span>
            <span className="mcat">{n.type}</span>
            <span className="msource">
              {n.source} · {n.date} · {n.time}
            </span>
          </div>
          <div className="mhline">{n.headline}</div>
          <div className="mcountry">
            <span className="hidot" style={{ background: tintHex(n.country) }} />
            {n.country}
          </div>
          <div className="mscores">
            <div className="mscore">
              <div className="mscorev">{n.score}</div>
              <div className="mscorek">Strategic</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.relevance)}</div>
              <div className="mscorek">UAE Relevance</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.deal)}</div>
              <div className="mscorek">Deal</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.riskLevel)}</div>
              <div className="mscorek">Risk</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.marketImpact)}</div>
              <div className="mscorek">Market</div>
            </div>
          </div>
        </div>

        <div className="mbody">
          <div className="msummary">{n.summary}</div>

          <div className="mblock">
            <div className="mblabel">
              <span className="mbi" />
              Full Detail
            </div>
            <div className="mbtext">{n.detail}</div>
          </div>

          <div className="mblock">
            <div className="mblabel">
              <span className="mbi" />
              Why This Matters to the UAE
            </div>
            <div className="mbtext">{n.why}</div>
          </div>

          <div className="mtwo">
            <div className="mcard2 opp">
              <div className="mc2k">Possible Opportunity</div>
              <div className="mc2t">{n.opportunity}</div>
            </div>
            <div className="mcard2 rsk">
              <div className="mc2k">Possible Risk</div>
              <div className="mc2t">{n.risk}</div>
            </div>
          </div>

          <div className="mactband">
            <span className={`act ${actClass(n.action)}`}>
              <span className="actd" />
              {n.action}
            </span>
            <div>
              <div className="mabk">Recommended UAE Action</div>
              <div className="mabv">{n.actionLine}</div>
            </div>
          </div>

          <div className="mblock">
            <div className="mblabel">
              <span className="mbi" />
              Related Sectors
            </div>
            <div className="mtags">
              {n.sectors.map((s) => (
                <span className="mtag nav" key={s}>
                  {s}
                </span>
              ))}
            </div>
          </div>

          <div className="mblock">
            <div className="mblabel">
              <span className="mbi" />
              Related Countries &amp; Intelligence
            </div>
            <div className="related">
              {related.map((r) => (
                <div
                  className="relrow"
                  key={r.name}
                  onClick={() => r.profiled && openCountryFromNews(r.name)}
                >
                  <span className="hidot" style={{ background: tintHex(r.name) }} />
                  <span className="rrn">{r.name}</span>
                  <span className="rrs">{r.sub}</span>
                  <span className="rrgo">→</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mfoot">
            <button className={`mbtn ${isSaved ? 'on' : ''}`} onClick={toggleSave}>
              {isSaved ? '★ Saved' : '☆ Save / Bookmark'}
            </button>
            <button className={`mbtn prio ${isPrio ? 'on' : ''}`} onClick={togglePrio}>
              {isPrio ? '● Flagged High Priority' : '○ Mark High Priority'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
