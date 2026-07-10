import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { COUNTRIES } from '../data/countries';
import { UPCOMING, UPDATES } from '../lib/constants';
import { actClass, displayAction, tierFromScore, tintHex } from '../lib/scoring';
import { matchNews } from '../lib/filters';

export function RightRail() {
  const { query, region, filters, openNews, selectCountry } = useApp();
  const { news } = useData();

  const hi = useMemo(
    () => news.filter((n) => matchNews(n, { query, region, filters })),
    [news, query, region, filters],
  );

  const topOpps = useMemo(
    () =>
      Object.keys(COUNTRIES)
        .map((name) => ({
          name,
          value: COUNTRIES[name].value,
          region: COUNTRIES[name].region,
          score: COUNTRIES[name].score,
        }))
        .sort((a, b) => b.value - a.value)
        .map((o, i) => ({ ...o, rank: i + 1 })),
    [],
  );

  return (
    <aside className="rail glass">
      <div className="railscroll">
        <div className="rsec">
          <div className="rhd">
            <div className="rhl">High-Impact Intelligence</div>
            <div className="rhc">{hi.length}</div>
          </div>
          {hi.map((n) => (
            <div
              key={n.id}
              className={`hicard t-${tierFromScore(n.score)}`}
              onClick={() => openNews(n.id)}
            >
              <div className="hitop">
                <span className="hiscore">{n.score}</span>
                <span className="hicat">{n.category}</span>
                <span className="hitime">{n.time}</span>
              </div>
              <div className="hihead">{n.headline}</div>
              <div className="hicountry">
                <span className="hidot" style={{ background: tintHex(n.country) }} />
                {n.country}
              </div>
              <div className="himeta">
                <span className="himi">
                  Relevance <b>{n.relevance}</b>
                </span>
                <span className="himi">
                  Deal <b>{n.deal}</b>
                </span>
                <span className="himi">
                  Risk <b>{n.riskLevel}</b>
                </span>
              </div>
              <div className="hiaction">
                <span className={`act ${actClass(displayAction(n))}`}>
                  <span className="actd" />
                  {displayAction(n)}
                </span>
                <span className="hiarrow">→</span>
              </div>
            </div>
          ))}
          {hi.length === 0 && (
            <div className="opnote" style={{ marginTop: 4 }}>
              No items match the active filters.
            </div>
          )}
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">Top Countries by Score</div>
            <div className="rhc">Strategic</div>
          </div>
          {topOpps.map((o) => (
            <div
              key={o.name}
              className={`opprow t-${o.score}`}
              onClick={() => selectCountry(o.name)}
            >
              <span className="rank">{o.rank}</span>
              <span className="dot" />
              <span className="oppn">{o.name}</span>
              <span className="oppr">{o.region}</span>
              <span className="oppv">{o.value}</span>
            </div>
          ))}
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">Upcoming Chairman Visits</div>
          </div>
          {UPCOMING.map(([country, date, detail]) => (
            <div
              key={country}
              className={`visit t-${COUNTRIES[country].score}`}
              onClick={() => selectCountry(country)}
            >
              <span className="vdate">{date}</span>
              <span className="vbar" />
              <div>
                <div className="vname">{country}</div>
                <div className="vsub">{detail}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="rsec">
          <div className="rhd">
            <div className="rhl">Recently Updated</div>
          </div>
          {UPDATES.map(([name, ago]) => (
            <div
              key={name}
              className={`upd t-${COUNTRIES[name].score}`}
              onClick={() => selectCountry(name)}
            >
              <span className="dot" />
              <span className="updn">{name}</span>
              <span className="updago">{ago}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
