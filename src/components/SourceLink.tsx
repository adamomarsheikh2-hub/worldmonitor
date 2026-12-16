// A link to a source. It looks like one but opens the in-page reader popup:
// a real <a href> could leave the page or open a tab (long press included).
import type { ReactNode } from 'react';
import { isWebUrl, openReader, type ReaderTarget } from '../lib/reader';

export function SourceLink({ to, className = '', title, children }: { to: ReaderTarget; className?: string; title?: string; children: ReactNode }) {
  if (!isWebUrl(to.url)) return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      className={`srclnk ${className}`}
      title={title}
      aria-haspopup="dialog"
      onClick={(e) => {
        e.stopPropagation();
        openReader(to);
      }}
    >
      {children}
    </button>
  );
}
