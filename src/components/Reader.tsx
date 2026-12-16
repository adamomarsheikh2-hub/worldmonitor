// The in-page reader popup: headline, publisher, time, what we hold about the
// story (our AI summary or the feed's own excerpt), the other outlets carrying
// it and the source address. If the publisher's headers allow framing, its own
// page can be read inside the popup, sandboxed so it can't navigate the site
// away or open windows. Articles are never copied.
import { useEffect, useRef, useState } from 'react';
import { appLocale, useLang } from '../i18n';
import { backReader, closeReader, isWebUrl, pushReader, useReader, type ReaderTarget } from '../lib/reader';
import { ESC_LAYER, useDialogFocus, useEscape } from '../lib/useEscape';
import { getFrameInfo, getReaderInfo, type FrameInfo, type ReaderInfo } from '../services/reader';
import './reader.css';

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** What the server holds about an article; null while loading or when the request failed. */
// eslint-disable-next-line react-refresh/only-export-components
export function useReaderInfo(url: string | undefined): { info: ReaderInfo | null; loading: boolean } {
  const [st, setSt] = useState<{ url: string; info: ReaderInfo | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    getReaderInfo(url)
      .then((info) => alive && setSt({ url, info }))
      .catch(() => alive && setSt({ url, info: null }));
    return () => {
      alive = false;
    };
  }, [url]);
  const cur = st && st.url === url ? st : null;
  return { info: cur?.info ?? null, loading: !!url && !cur };
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard API (plain http) or no permission: the old way.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.readOnly = true;
    ta.style.cssText = 'position:fixed;left:-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      /* not supported */
    }
    ta.remove();
    return ok;
  }
}

/** Source address with a copy button, and "Read here" when the site may be framed. */
export function SourceBox({ url, source, page = false, onRead }: { url: string; source?: string; page?: boolean; onRead: (frameUrl: string) => void }) {
  const { t } = useLang();
  const [res, setRes] = useState<{ for: string; d: FrameInfo } | null>(null);
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  useEffect(() => {
    let alive = true;
    setCopied(null);
    getFrameInfo(url)
      .then((d) => alive && setRes({ for: url, d }))
      .catch(() => alive && setRes({ for: url, d: { frame: 'unknown', url } }));
    return () => {
      alive = false;
    };
  }, [url]);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(id);
  }, [copied]);
  const info = res?.for === url ? res.d : null;
  // The resolved address is the publisher's own (Google News links redirect).
  const address = info?.url ?? url;
  const src = source || hostOf(address);
  return (
    <div className="rd-src">
      <div className="rd-lbl">{t('rd.address')}</div>
      <div className="rd-addr">
        <span className="rd-url">{address}</span>
        <button type="button" className="rd-btn" onClick={() => void copyText(address).then((ok) => setCopied(ok ? 'ok' : 'fail'))}>
          <span aria-live="polite">{t(copied === 'ok' ? 'rd.copied' : copied === 'fail' ? 'rd.copyFail' : 'rd.copy')}</span>
        </button>
      </div>
      {!info ? (
        <p className="rd-note">{t('rd.checking')}</p>
      ) : info.frame === 'yes' ? (
        <button type="button" className="rd-btn rd-read" onClick={() => onRead(info.url)}>
          {t(page ? 'rd.show' : 'rd.read')}
        </button>
      ) : (
        <p className="rd-note">{t(info.frame === 'no' ? 'rd.blocked' : 'rd.unknown', { src })}</p>
      )}
    </div>
  );
}

/** Other publishers' headlines for the same story. */
export function Outlets({ list, onOpen }: { list: ReaderInfo['outlets']; onOpen: (target: ReaderTarget) => void }) {
  const { t, ago } = useLang();
  if (!list.length) return null;
  return (
    <div className="rd-outlets">
      <div className="rd-lbl">{t('rd.outlets')}</div>
      {list.map((o) => (
        <button type="button" key={o.url} className="rd-outlet" onClick={() => onOpen({ ...o, kind: 'news' })}>
          <span className="rd-outlet-m">
            <bdi>{o.source}</bdi> · {ago(o.publishedMs)}
          </span>
          <span className="rd-outlet-t">{o.title}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The publisher's own page inside the popup. The sandbox leaves out popups,
 * top navigation, forms, downloads and dialogs.
 */
export function SourceFrame({ url, title, source }: { url: string; title: string; source?: string }) {
  const { t } = useLang();
  return (
    <>
      <p className="rd-framenote">{t('rd.frameNote', { src: source || hostOf(url) })}</p>
      <iframe
        className="rd-frame"
        src={url}
        title={title}
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        allow="fullscreen 'none'; camera 'none'; microphone 'none'; geolocation 'none'"
      />
    </>
  );
}

export function Reader() {
  const stack = useReader();
  const cur = stack[stack.length - 1];
  const { t, ago } = useLang();
  const [frame, setFrame] = useState<{ for: ReaderTarget; url: string } | null>(null);
  const news = cur?.kind !== 'page';
  const { info, loading } = useReaderInfo(cur && news ? cur.url : undefined);
  const dlg = useRef<HTMLDivElement>(null);
  useEscape(!!cur, ESC_LAYER.reader, closeReader);
  useDialogFocus(!!cur, dlg);
  // The view it was opened from is gone (terminal ↔ globe): close it too.
  useEffect(() => closeReader, []);
  if (!cur) return null;

  const own = (cur.source ?? '').toLowerCase();
  const outlets = [...(cur.outlets ?? []), ...(info?.outlets ?? [])].filter(
    (o, i, all): o is ReaderInfo['outlets'][number] =>
      isWebUrl(o.url) && o.source.toLowerCase() !== own && all.findIndex((x) => x.source.toLowerCase() === o.source.toLowerCase()) === i,
  );
  const frameUrl = frame?.for === cur ? frame.url : null;
  const back = frameUrl ? () => setFrame(null) : stack.length > 1 ? backReader : null;
  return (
    <div className="scrim rd-scrim" onClick={closeReader}>
      <div
        className={`modal rd-modal${frameUrl ? ' framed' : ''}`}
        ref={dlg}
        role="dialog"
        aria-modal="true"
        aria-label={cur.title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rd-head">
          <div className="rd-bar">
            {back && (
              <button type="button" className="rd-btn" onClick={back}>
                ‹ {t(frameUrl ? 'rd.summary' : 'rd.back')}
              </button>
            )}
            <span className="rd-meta">
              <bdi>{cur.source || hostOf(cur.url)}</bdi>
              {!!cur.publishedMs && (
                <time dateTime={new Date(cur.publishedMs).toISOString()}>
                  {' · '}
                  {new Date(cur.publishedMs).toLocaleString(appLocale(), { dateStyle: 'medium', timeStyle: 'short' })} ({ago(cur.publishedMs)})
                </time>
              )}
            </span>
            <button type="button" className="rd-close" aria-label={t('ui.close')} onClick={closeReader}>
              ✕
            </button>
          </div>
          <div className="rd-title" dir="auto">
            {cur.title}
          </div>
        </div>
        {frameUrl ? (
          <SourceFrame url={frameUrl} title={cur.title} source={cur.source} />
        ) : (
          <div className="rd-body">
            {news && loading && <div className="cp-skel" style={{ width: '80%' }} />}
            {info?.ai && (
              <div className="rd-sec">
                <div className="rd-lbl">{t('rd.ai')}</div>
                <p dir="auto">{info.ai.text}</p>
                <p className="rd-note">
                  {t('nm.ai', {
                    basis: t(info.ai.basis === 'article' ? 'nm.basisArticle' : 'nm.basisSummary'),
                    model: info.ai.model ? ` · ${info.ai.model}` : '',
                  })}
                </p>
              </div>
            )}
            {info && !info.ai && info.excerpt && (
              <div className="rd-sec">
                <div className="rd-lbl">{t('rd.excerpt')}</div>
                <p dir="auto">{info.excerpt}</p>
              </div>
            )}
            {info && !info.ai && !info.excerpt && <p className="rd-note">{t('rd.noExcerpt')}</p>}
            <SourceBox url={cur.url} source={cur.source} page={!news} onRead={(url) => setFrame({ for: cur, url })} />
            <Outlets list={outlets} onOpen={pushReader} />
          </div>
        )}
      </div>
    </div>
  );
}
