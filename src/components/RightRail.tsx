import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { useWorld } from '../state/WorldContext';
import { actClass, displayAction, tierFromScore } from '../lib/scoring';
import { matchNews } from '../lib/filters';
import { Flag } from './Flag';
import { CATEGORY_LABELS, THREAT_COLORS, ago, getHotspots, type Headline } from '../services/world';

export function RightRail() {
  const { query, region, filters, openNews, openPanel } = useApp();
  const { news } = useData();
  const { threat, byIso3, isoForName } = useWorld();
  const [signals, setSignals] = useState<(Headline & { iso3: string })[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      getHotspots()
        .then((r) => alive && setSignals(r.items))
        .catch(() => {});
    load();
    const t = setInterval(load, 90000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const hotspots = useMemo(
    () =>
      Object.entries(threat)
        .map(([iso3, t]) => ({ iso3, ...t, name: byIso3[iso3]?.name ?? iso3, flag: byIso3[iso3]?.flag ?? '' }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 12),
    [threat, byIso3],
  );

  const stories = useMemo(
    () =>
      news.filter((n) =>
        matchNews(n, { query, region, filters }, (name) => {
          const iso = isoForName(name);
          return iso ? byIso3[iso]?.region : undefined;
        }),
      ),
    [news, query, region, filters, isoForName, byIso3],
  );

  return (
    <aside className="rail glass">
      <div className="railscroll">
        <div className="rsec">
          <div className="rhd">
            <div className="rhl">Hotspots</div>
            <div className="rhc">Threat</div>
          </div>
          {hotspots.length === 0 && <div className="opnote">Sweeping the world’s news… first readings appear within a minute.</div>}
          {hotspots.map((h, i) => (
            <div key={h.iso3} className="hotrow" onClick={() => openPanel(h.iso3)}>
              <span className="rank">{i + 1}</span>
              <span className="hotflag">
                <Flag iso3={h.iso3} size={12} />
              </span>
              <span className="oppn">{h.name}</span>
              <span className="hotlvl" style={{ color: THREAT_COLORS[h.level] }}>
                {h.level}
              </span>
              <span className="hotv" style={{ background: THREAT_COLORS[h.level] }}>
                {h.score}
              </span>
            </div>
          ))}
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">Live signals</div>
            <div className="rhc">{signals.length}</div>
          </div>
          {signals.slice(0, 18).map((s) => (
            <div key={s.url || s.title} className="sigcard" onClick={() => openPanel(s.iso3)}>
              <div className="sigtop">
                <span className="sigcc">
                  <Flag iso3={s.iso3} size={10} /> {byIso3[s.iso3]?.name ?? s.iso3}
                </span>
                <span className="sigcat">{CATEGORY_LABELS[s.categories[0]]}</span>
                <span className="sigtime">{ago(s.publishedMs)}</span>
              </div>
              <div className="sighead">{s.title}</div>
              <div className="sigsrc">
                {s.source}
                {s.url && (
                  <a href={s.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                    Read ↗
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">Business &amp; markets</div>
            <div className="rhc">{stories.length}</div>
          </div>
          {stories.map((n) => (
            <div key={n.id} className={`hicard t-${tierFromScore(n.score)}`} onClick={() => openNews(n.id)}>
              <div className="hitop">
                <span className="hiscore">{n.score}</span>
                <span className="hicat">{n.category}</span>
                <span className="hitime">{n.time}</span>
              </div>
              <div className="hihead">{n.headline}</div>
              <div className="hicountry">{n.country}</div>
              <div className="hiaction">
                <span className={`act ${actClass(displayAction(n))}`}>
                  <span className="actd" />
                  {displayAction(n)}
                </span>
                <span className="hiarrow">→</span>
              </div>
            </div>
          ))}
          {stories.length === 0 && (
            <div className="opnote" style={{ marginTop: 4 }}>
              No stories match the active filters.
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
