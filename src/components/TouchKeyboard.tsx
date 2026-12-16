// On-screen keyboard for touchscreens without one (the site also runs
// fullscreen on a kiosk with no keyboard). It opens when a text field is
// focused by touch or pen and types into that field, which keeps the focus.
// Android and iOS bring their own keyboard, so there it stays out of the way;
// elsewhere the field gets inputmode="none" while ours is in use, so the
// system's doesn't open as well. Mouse users see it only when they turn it on.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useLang, type StringKey } from '../i18n';
import './keyboard.css';

// ---- setting (remembered) ---------------------------------------------------------
type Pref = 'auto' | 'on' | 'off';
const PREFS: Pref[] = ['auto', 'on', 'off'];
const LS_KB = 'wmKeyboard';
let pref: Pref = (() => {
  try {
    const v = localStorage.getItem(LS_KB) as Pref | null;
    return v && PREFS.includes(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
})();
const subs = new Set<() => void>();
const setPref = (p: Pref) => {
  pref = p;
  try {
    localStorage.setItem(LS_KB, p);
  } catch {
    /* ignore */
  }
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
const usePref = () => useSyncExternalStore(subscribe, () => pref);

/** Phones and tablets with a system keyboard of their own (iPadOS reports itself as a Mac). */
const NATIVE_KEYBOARD =
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);

// ---- typing into a field -------------------------------------------------------------
type Field = HTMLInputElement | HTMLTextAreaElement;
const TEXT_TYPES = ['text', 'search', 'email', 'url', 'tel', 'password', 'number'];
const asField = (n: EventTarget | null): Field | null =>
  (n instanceof HTMLTextAreaElement || (n instanceof HTMLInputElement && TEXT_TYPES.includes(n.type))) && !n.readOnly && !n.disabled ? n : null;

/**
 * Replace the selection (or the character before the caret) with text.
 * setRangeText changes the value without React noticing; the input event that
 * follows makes it read the new value, as after real typing.
 */
function edit(el: Field, text: string, back = false) {
  let from = el.selectionStart;
  const to = el.selectionEnd;
  if (from == null || to == null) {
    // email / number fields have no caret position: work at the end.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const next = back ? el.value.slice(0, -1) : el.value + text;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, next);
  } else {
    if (back && from === to) {
      if (!from) return;
      // A whole character, not half of a surrogate pair (emoji).
      from -= [...el.value.slice(0, from)].pop()!.length;
    }
    if (el.maxLength >= 0) text = text.slice(0, Math.max(0, el.maxLength - (el.value.length - (to - from))));
    el.setRangeText(text, from, to, 'end');
  }
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: back ? 'deleteContentBackward' : 'insertText', data: back ? null : text }));
  // Keep the caret in sight in a long single-line text.
  if (el.selectionEnd === el.value.length) el.scrollLeft = el.scrollWidth;
}

function moveCaret(el: Field, by: 1 | -1) {
  const at = el.selectionStart;
  const end = el.selectionEnd;
  if (at == null || end == null) return;
  const to = at === end ? Math.max(0, Math.min(el.value.length, at + by)) : by < 0 ? at : end;
  el.setSelectionRange(to, to);
}

/** Enter as the field's own handlers expect it: keydown first, then the browser's default. */
function pressEnter(el: Field) {
  const go = el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
  if (el instanceof HTMLTextAreaElement) {
    if (go) edit(el, '\n');
    return;
  }
  if (go) el.form?.requestSubmit();
  el.blur(); // a one-line field is done: the keyboard makes room for the result
}

// ---- layouts -------------------------------------------------------------------------
const LETTERS = {
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  de: ['qwertzuiopü', 'asdfghjklöä', 'yxcvbnmß'],
};
const SYMBOLS = ['1234567890', '@#€$%&*-+=', '()"\'/:;!?_'];
const upper = (c: string) => (c === 'ß' ? c : c.toUpperCase());

export function TouchKeyboard() {
  const { t, lang } = useLang();
  const mode = usePref();
  const [field, setField] = useState<Field | null>(null);
  const [page, setPage] = useState<'abc' | 'sym'>('abc');
  const [shift, setShift] = useState<'off' | 'once' | 'lock'>('off');
  const box = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<Field | null>(null);
  fieldRef.current = field;

  // Which fields get the keyboard.
  useEffect(() => {
    if (mode === 'off' || (mode === 'auto' && NATIVE_KEYBOARD)) return;
    let pointer = 'mouse';
    let at = 0;
    let pressed = false;
    let closing: ReturnType<typeof setTimeout> | undefined;
    const byTouch = () => mode === 'on' || (pointer !== 'mouse' && Date.now() - at < 1500);
    const held = new Map<Field, string | null>(); // inputmode to put back
    const take = (el: Field) => {
      if (!held.has(el)) held.set(el, el.getAttribute('inputmode'));
      el.setAttribute('inputmode', 'none');
    };
    const release = (el: Field) => {
      const v = held.get(el);
      if (v === undefined) return;
      held.delete(el);
      if (v == null) el.removeAttribute('inputmode');
      else el.setAttribute('inputmode', v);
    };
    const open = (el: Field) => {
      take(el);
      if (fieldRef.current !== el) {
        setPage('abc');
        setShift('off');
      }
      clearTimeout(closing);
      setField(el);
    };
    const onDown = (e: PointerEvent) => {
      pressed = true;
      if (box.current?.contains(e.target as Node)) return;
      pointer = e.pointerType;
      at = Date.now();
      // Before the focus, so the system keyboard doesn't flash up.
      const el = asField(e.target);
      if (el && byTouch()) take(el);
    };
    const onFocus = (e: FocusEvent) => {
      const el = asField(e.target);
      if (el && byTouch()) open(el);
    };
    // A tap on a field that still has the focus brings a hidden keyboard back.
    const onClick = (e: MouseEvent) => {
      const el = asField(e.target);
      if (el && el === document.activeElement && byTouch()) open(el);
    };
    const onBlur = (e: FocusEvent) => {
      const el = asField(e.target);
      // Switching windows also blurs; the field is then still the active one.
      if (!el || document.activeElement === el) return;
      release(el);
      // Pressing a button (Send, a close button) blurs the field before the
      // click. Closing now would move the button away from under the finger,
      // so wait until the press is over.
      const close = () => {
        if (pressed) closing = setTimeout(close, 60);
        else if (document.activeElement !== el) setField((f) => (f === el ? null : f));
      };
      clearTimeout(closing);
      closing = setTimeout(close, 120);
    };
    const onUp = () => {
      pressed = false;
    };
    // Someone types on a real keyboard: ours isn't needed.
    const onKey = (e: KeyboardEvent) => {
      if (mode === 'auto' && e.isTrusted && e.key.length === 1) setField(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('click', onClick, true);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      clearTimeout(closing);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      window.removeEventListener('click', onClick, true);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      window.removeEventListener('keydown', onKey, true);
      for (const el of [...held.keys()]) release(el);
      setField(null);
    };
  }, [mode]);

  // A field that is removed or hidden (its dialog closed) sends no blur.
  useEffect(() => {
    if (!field) return;
    const id = setInterval(() => {
      if (!field.isConnected || !field.getClientRects().length) setField(null);
    }, 250);
    return () => clearInterval(id);
  }, [field]);

  // Make room: --kb-h lets the layout end above the keyboard (keyboard.css);
  // a field still covered is scrolled, or the page moved up, into view.
  useLayoutEffect(() => {
    if (!field || !box.current) return;
    const root = document.documentElement;
    const app = document.getElementById('root')!;
    const place = () => {
      const h = box.current?.offsetHeight ?? 0;
      root.style.setProperty('--kb-h', `${h}px`);
      app.style.transform = '';
      const free = window.innerHeight - h - 8;
      if (field.getBoundingClientRect().bottom > free) field.scrollIntoView({ block: 'center' });
      const over = field.getBoundingClientRect().bottom - free;
      if (over > 0) app.style.transform = `translateY(${-Math.ceil(over)}px)`;
    };
    root.classList.add('kb-open');
    place();
    const settled = setTimeout(place, 500); // after the panels' own transitions
    window.addEventListener('resize', place);
    return () => {
      clearTimeout(settled);
      window.removeEventListener('resize', place);
      root.classList.remove('kb-open');
      root.style.removeProperty('--kb-h');
      app.style.transform = '';
    };
  }, [field, lang]);

  // Backspace and the arrows repeat while held.
  const repeat = useRef<{ wait?: ReturnType<typeof setTimeout>; tick?: ReturnType<typeof setInterval> }>({});
  const stop = () => {
    clearTimeout(repeat.current.wait);
    clearInterval(repeat.current.tick);
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (!field) stop();
  }, [field]);

  if (!field) return null;

  const type = (c: string) => {
    edit(field, shift === 'off' ? c : upper(c));
    if (shift === 'once') setShift('off');
  };
  // Keys act when pressed, for fast typing. Those that can close the keyboard
  // ('release') act on the click instead: gone before the finger lifts, the
  // click would land on whatever is under it.
  const key = (label: string, aria: string | undefined, act: () => void, cls = '', when: 'press' | 'hold' | 'release' = 'press') => (
    <button
      key={aria ?? label}
      type="button"
      tabIndex={-1}
      className={`kb-key ${cls}`}
      aria-label={aria}
      onPointerDown={(e) => {
        if (e.button !== 0 || when === 'release') return;
        act();
        if (when !== 'hold') return;
        stop();
        repeat.current.wait = setTimeout(() => {
          repeat.current.tick = setInterval(act, 60);
        }, 420);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      // A click without a pointer (screen reader): no pointerdown came first.
      onClick={(e) => (when === 'release' || e.detail === 0) && act()}
    >
      {label}
    </button>
  );
  const rows = page === 'abc' ? LETTERS[lang] : SYMBOLS;
  const chars = (row: string) => [...row].map((c) => key(shift === 'off' ? c : upper(c), undefined, () => type(c)));
  return createPortal(
    <div
      className="kb"
      ref={box}
      role="group"
      aria-label={t('kb.title')}
      // The field keeps the focus: pressing a key must not take it.
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="kb-in">
        <div className="kb-row">{chars(rows[0])}</div>
        <div className="kb-row">{chars(rows[1])}</div>
        <div className="kb-row">
          {page === 'abc' &&
            key(
              shift === 'lock' ? '⇪' : '⇧',
              t('kb.shift'),
              () => setShift((s) => (s === 'off' ? 'once' : s === 'once' ? 'lock' : 'off')),
              `kb-fn ${shift !== 'off' ? 'on' : ''}`,
            )}
          {chars(rows[2])}
          {key('⌫', t('kb.back'), () => edit(field, '', true), 'kb-fn', 'hold')}
        </div>
        <div className="kb-row">
          {key(page === 'abc' ? '123' : 'ABC', t(page === 'abc' ? 'kb.symbols' : 'kb.letters'), () => setPage(page === 'abc' ? 'sym' : 'abc'), 'kb-fn')}
          {key(',', undefined, () => edit(field, ','))}
          {key(t('kb.space'), undefined, () => edit(field, ' '), 'kb-space')}
          {key('.', undefined, () => edit(field, '.'))}
          {key('←', t('kb.left'), () => moveCaret(field, -1), 'kb-arrow', 'hold')}
          {key('→', t('kb.right'), () => moveCaret(field, 1), 'kb-arrow', 'hold')}
          {key('⏎', t('kb.enter'), () => pressEnter(field), 'kb-fn kb-enter', 'release')}
          {key('▾', t('kb.hide'), () => field.blur(), 'kb-fn', 'release')}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Button with a small menu: automatic (touch only), always on, off. */
export function KeyboardSetting({ className = '' }: { className?: string }) {
  const { t } = useLang();
  const mode = usePref();
  const [at, setAt] = useState<CSSProperties | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!menu.current?.contains(n) && !btn.current?.contains(n)) setAt(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAt(null);
    const close = () => setAt(null);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [at]);
  const toggle = () => {
    if (at || !btn.current) return setAt(null);
    const r = btn.current.getBoundingClientRect();
    const W = 250;
    const H = 190;
    setAt({
      width: W,
      left: Math.max(8, Math.min(window.innerWidth - W - 8, r.left)),
      top: r.bottom + 8 + H > window.innerHeight ? Math.max(8, r.top - H - 8) : r.bottom + 8,
    });
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`kb-set ${className}`}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={t('kb.title')}
        title={t('kb.title')}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
          <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14.2h8" />
        </svg>
      </button>
      {at &&
        createPortal(
          <div className="kb-menu" style={at} ref={menu} role="menu" aria-label={t('kb.title')}>
            <div className="kb-menu-t">{t('kb.title')}</div>
            {PREFS.map((p) => (
              <button
                key={p}
                type="button"
                role="menuitemradio"
                aria-checked={mode === p}
                onClick={() => {
                  setPref(p);
                  setAt(null);
                }}
              >
                <span aria-hidden="true">{mode === p ? '●' : '○'}</span> {t(`kb.${p}` as StringKey)}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
