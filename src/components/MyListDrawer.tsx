import { useRef } from 'react';
import { useApp } from '../state/AppContext';
import { ESC_LAYER, useDialogFocus, useEscape } from '../lib/useEscape';
import { useData } from '../state/DataContext';
import { actClass, tierFromScore, tintHex } from '../lib/scoring';
import { BookmarkIcon, StarIcon } from './icons';
import type { NewsItem } from '../types';
import { useLang } from '../i18n';
import { useCountryName, useTerm } from '../lib/terms';

/** `text` with its `{b}` placeholder filled by `b` in bold. */
function withBold(text: string, b: string) {
  const [before, after = ''] = text.split('{b}');
  return (
    <>
      {before}
      <b>{b}</b>
      {after}
    </>
  );
}

export function MyListDrawer() {
  const { listOpen, closeList, saved, prio, openFromList } = useApp();
  const { news } = useData();
  const { t } = useLang();
  const term = useTerm();
  const country = useCountryName();
  useEscape(listOpen, ESC_LAYER.list, closeList);
  const dlg = useRef<HTMLDivElement>(null);
  useDialogFocus(listOpen, dlg);

  if (!listOpen) return null;

  const prioItems = news.filter((n) => prio[n.id]);
  const savedItems = news.filter((n) => saved[n.id]);

  const Row = ({ n }: { n: NewsItem }) => (
    <div className={`lrow t-${tierFromScore(n.score)}`} onClick={() => openFromList(n.id)}>
      <span className="hidot" style={{ background: tintHex(n.country) }} />
      <div className="lmain">
        <div className="lhead">{n.headline}</div>
        <div className="lmeta">
          {country(n.country)} · {term(n.category)}
        </div>
      </div>
      <span className={`act ${actClass(n.action)}`}>
        <span className="actd" />
        {term(n.action)}
      </span>
      <span className="lgo">→</span>
    </div>
  );

  return (
    <div className="scrim drawerscrim" onClick={closeList}>
      <div
        className="drawer"
        ref={dlg}
        role="dialog"
        aria-modal="true"
        aria-label={t('top.list')}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawerhd">
          <div>
            <div className="drawertitle">{t('top.list')}</div>
            <div className="drawersub">{t('ml.sub')}</div>
          </div>
          <button className="mclose" aria-label={t('ui.close')} onClick={closeList}>
            ✕
          </button>
        </div>
        <div className="drawerbody">
          <div className="drawersec">
            <div className="drawerseclbl">
              <StarIcon />
              {t('ml.prio')}
              <span className="drawerseccount">{prioItems.length}</span>
            </div>
            {prioItems.map((n) => (
              <Row n={n} key={n.id} />
            ))}
            {prioItems.length === 0 && (
              <div className="lempty">
                {withBold(t('ml.noPrio'), t('nm.flag').slice(2))}
              </div>
            )}
          </div>
          <div className="drawersec">
            <div className="drawerseclbl">
              <BookmarkIcon />
              {t('ml.bookmarks')}
              <span className="drawerseccount">{savedItems.length}</span>
            </div>
            {savedItems.map((n) => (
              <Row n={n} key={n.id} />
            ))}
            {savedItems.length === 0 && (
              <div className="lempty">
                {withBold(t('ml.noSaved'), t('nm.save').slice(2))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
