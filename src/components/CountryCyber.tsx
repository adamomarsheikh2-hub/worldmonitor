// Country panel "Cyber" tab: ransomware leak-site victims (30 days) and cyber news.
import { useEffect, useState } from 'react';
import { useLang } from '../i18n';
import { useTerm } from '../lib/terms';
import { getCyberCountry, type CyberCountry as Data } from '../services/layers';
import { SourceLink } from './SourceLink';

export function CountryCyber({ iso3 }: { iso3: string }) {
  const { t, ago } = useLang();
  const T = useTerm();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    setD(null);
    setErr(false);
    let alive = true;
    getCyberCountry(iso3)
      .then((r) => alive && setD(r))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [iso3]);

  if (err) return <div className="cp-empty">{t('cp.loadFail')}</div>;
  if (!d) {
    return (
      <div className="cp-sec">
        {[70, 90, 60].map((w, i) => (
          <div className="cp-skel" key={i} style={{ width: `${w}%` }} />
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="cp-sec">
        <div className="cp-sechd">
          {t('cy.victims')} · {d.victimsTotal}
        </div>
        <p className="cp-note">{t('cy.victimsNote')}</p>
        {d.victimsAt == null && <div className="cp-note">{t('cy.pending')}</div>}
        {d.victimsAt != null && d.victims.length === 0 && <div className="cp-note">{t('cy.none')}</div>}
        <div className="cy-list">
          {d.victims.map((v, i) => (
            <div className="cy-row" key={v.name + i}>
              <div className="cy-name">{v.name}</div>
              <div className="cy-meta">
                <span className="cy-group">{v.group}</span>
                {v.sector && v.sector !== 'Not Found' && <span>{T(v.sector)}</span>}
                <span>{ago(v.discoveredMs)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="cp-sec">
        <div className="cp-sechd">{t('cy.news')}</div>
        {d.news.length === 0 && <div className="cp-note">{t('cp.noNews')}</div>}
        <div className="cp-news">
          {d.news.map((n) => (
            <SourceLink className="cp-nitem" key={n.url || n.title} to={{ url: n.url, title: n.title, source: n.source, publishedMs: n.publishedMs }}>
              <span className="cp-nmeta">
                {n.source} · {ago(n.publishedMs)}
              </span>
              <span className="cp-ntitle">{n.title}</span>
            </SourceLink>
          ))}
        </div>
        <div className="cp-src">{t('cy.sources')}</div>
      </div>
    </>
  );
}
