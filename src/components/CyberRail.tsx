// Rail section: newest actively-exploited vulnerabilities (CISA KEV) and the
// most active ransomware groups.
import { useEffect, useState } from 'react';
import { appLocale, useLang } from '../i18n';
import { getCyber, type CyberOverview } from '../services/layers';
import { SourceLink } from './SourceLink';

/** "2026-12-14" as "14 Dec" / "14. Dez." */
const shortDate = (d: string) =>
  /^\d{4}-\d\d-\d\d$/.test(d)
    ? new Date(`${d}T12:00:00Z`).toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' })
    : d;

export function CyberRail() {
  const { t } = useLang();
  const [d, setD] = useState<CyberOverview | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      getCyber()
        .then((r) => alive && setD(r))
        .catch(() => {});
    load();
    const timer = setInterval(load, 15 * 60 * 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  if (!d || (!d.kev.length && !d.topGroups.length)) return null;

  return (
    <div className="rsec">
      <div className="rhd">
        <div className="rhl">{t('cy.title')}</div>
        {d.victimsTotal > 0 && <div className="rhc">{t('cy.victims30', { n: d.victimsTotal })}</div>}
      </div>
      {d.kev.slice(0, 5).map((k) => (
        <SourceLink className="sigcard" key={k.cve} to={{ url: `https://nvd.nist.gov/vuln/detail/${k.cve}`, title: `${k.cve} · ${k.vendor} ${k.product}`, source: 'NVD', kind: 'page' }}>
          <div className="sigtop">
            <span className="sigcc">{k.cve}</span>
            {k.ransomware && <span className="sigcat">{t('cy.ransomUse')}</span>}
            <span className="sigtime">{shortDate(k.added)}</span>
          </div>
          <div className="sighead">
            {k.vendor} {k.product}
          </div>
        </SourceLink>
      ))}
      {d.topGroups.length > 0 && (
        <div className="cy-groups">
          <span className="cy-groups-k">{t('cy.groups')}</span>
          {d.topGroups.slice(0, 6).map((g) => (
            <span className="cy-chip" key={g.name}>
              {g.name} <strong>{g.count}</strong>
            </span>
          ))}
        </div>
      )}
      <div className="cp-src">{t('cy.kevNote')}</div>
    </div>
  );
}
