import { useRef } from 'react';
import { useApp } from '../state/AppContext';
import { ESC_LAYER, useDialogFocus, useEscape } from '../lib/useEscape';
import { useData } from '../state/DataContext';
import { actClass, tierFromScore, tintHex } from '../lib/scoring';
import { BookmarkIcon, StarIcon } from './icons';
import type { NewsItem } from '../types';

export function MyListDrawer() {
  const { listOpen, closeList, saved, prio, openFromList } = useApp();
  const { news } = useData();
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
          {n.country} · {n.category}
        </div>
      </div>
      <span className={`act ${actClass(n.action)}`}>
        <span className="actd" />
        {n.action}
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
        aria-label="My List"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawerhd">
          <div>
            <div className="drawertitle">My List</div>
            <div className="drawersub">Saved bookmarks &amp; high-priority intelligence</div>
          </div>
          <button className="mclose" aria-label="Close" onClick={closeList}>
            ✕
          </button>
        </div>
        <div className="drawerbody">
          <div className="drawersec">
            <div className="drawerseclbl">
              <StarIcon />
              High Priority
              <span className="drawerseccount">{prioItems.length}</span>
            </div>
            {prioItems.map((n) => (
              <Row n={n} key={n.id} />
            ))}
            {prioItems.length === 0 && (
              <div className="lempty">
                Nothing flagged yet. Open an item and tap <b>Mark High Priority</b>.
              </div>
            )}
          </div>
          <div className="drawersec">
            <div className="drawerseclbl">
              <BookmarkIcon />
              Bookmarks
              <span className="drawerseccount">{savedItems.length}</span>
            </div>
            {savedItems.map((n) => (
              <Row n={n} key={n.id} />
            ))}
            {savedItems.length === 0 && (
              <div className="lempty">
                No bookmarks yet. Open an item and tap <b>Save / Bookmark</b>.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
