// Floating "Ask AI" chat. Answers come from the server, which grounds them in
// the app's live news, Telegram posts and threat data. Focus follows the
// country currently open (iso3 prop).
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../i18n';
import { ESC_LAYER, useEscape } from '../lib/useEscape';
import { ChatError, askChat, type ChatErrorCode, type ChatTurn } from '../services/world';
import { Retry } from './Retry';

const LS_CHAT = 'wmChat';

function renderText(text: string) {
  // Minimal formatting: paragraphs, bullet lines and **bold**.
  return text.split(/\n{2,}/).map((para, i) => {
    const lines = para.split('\n');
    const bullets = lines.every((l) => /^\s*[-*•]\s+/.test(l));
    const inline = (s: string) =>
      s.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={j}>{part.slice(2, -2)}</strong> : part,
      );
    return bullets ? (
      <ul key={i}>
        {lines.map((l, j) => (
          <li key={j}>{inline(l.replace(/^\s*[-*•]\s+/, ''))}</li>
        ))}
      </ul>
    ) : (
      <p key={i}>
        {lines.map((l, j) => (
          <span key={j}>
            {inline(l)}
            {j < lines.length - 1 && <br />}
          </span>
        ))}
      </p>
    );
  });
}

export function ChatWidget({ iso3, focusName, className = '' }: { iso3: string | null; focusName?: string; className?: string }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>(() => {
    try {
      const v: unknown = JSON.parse(sessionStorage.getItem(LS_CHAT) || '[]');
      // A stored "null" or object would crash `turns.length` on render.
      return Array.isArray(v) ? (v.filter((x) => x && typeof x.content === 'string') as ChatTurn[]) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ChatErrorCode | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(LS_CHAT, JSON.stringify(turns.slice(-20)));
    } catch {
      /* ignore */
    }
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, busy, err]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  // Escape closes the chat first, not the country panel under it.
  useEscape(open, ESC_LAYER.chat, () => setOpen(false));

  const send = (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    // A question that got no answer is replaced, not sent along with the new one.
    const before = turns[turns.length - 1]?.role === 'user' ? turns.slice(0, -1) : turns;
    setInput('');
    void ask([...before, { role: 'user', content: q }]);
  };
  const ask = async (next: ChatTurn[]) => {
    setTurns(next);
    setErr(null);
    setBusy(true);
    try {
      const reply = await askChat(next, iso3, lang);
      setTurns([...next, { role: 'assistant', content: reply }]);
    } catch (e) {
      setErr(e instanceof ChatError ? e.code : 'ai-failed');
    } finally {
      setBusy(false);
    }
  };

  const suggestions = [t('chat.s1'), ...(focusName ? [t('chat.s2', { name: focusName })] : []), t('chat.s3')];

  return (
    <div className={`chatw ${open ? 'open' : ''} ${className}`}>
      {open && (
        <div className="chat-panel glass" role="dialog" aria-label={t('chat.title')}>
          <div className="chat-hd">
            <div>
              <div className="chat-title">{t('chat.title')}</div>
              {focusName && <div className="chat-focus">{t('chat.about', { name: focusName })}</div>}
            </div>
            {turns.length > 0 && (
              <button className="chat-clear" onClick={() => {
                setTurns([]);
                setErr(null);
              }}>
                {t('chat.clear')}
              </button>
            )}
            <button className="chat-x" onClick={() => setOpen(false)} aria-label={t('ui.close')}>
              ×
            </button>
          </div>
          <div className="chat-body" ref={bodyRef}>
            {turns.length === 0 && (
              <div className="chat-intro">
                <p>{t('chat.hello')}</p>
                {suggestions.map((s) => (
                  <button key={s} className="chat-sugg" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {turns.map((m, i) => (
              <div key={i} className={`chat-msg ${m.role}`}>
                {m.role === 'assistant' ? renderText(m.content) : m.content}
              </div>
            ))}
            {busy && <div className="chat-msg assistant chat-busy">{t('chat.thinking')}</div>}
            {err && !busy && turns.length > 0 && <Retry text={t(`chat.err.${err}`)} onRetry={() => void ask(turns)} />}
          </div>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              placeholder={t('chat.placeholder')}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              maxLength={1500}
            />
            <button type="submit" disabled={busy || !input.trim()}>
              {t('chat.send')}
            </button>
          </form>
          <div className="chat-disc">{t('chat.disclaimer')}</div>
        </div>
      )}
      <button className="chat-fab" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="chat-fab-dot" />
        {t('chat.open')}
      </button>
    </div>
  );
}
