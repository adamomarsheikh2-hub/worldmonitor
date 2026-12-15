import { useEffect, useRef } from 'react';
import { anyOverlayOpen } from './useEscape';

/** No pointer, key, wheel or touch input for this long fades the overlay UI. */
export const IDLE_FADE_MS = 30000;
const CLASS = 'ui-idle';
/** Fired on window when the idle state changes; `detail` is true on entering idle. */
export const IDLE_EVENT = 'wm:idle';
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'focusin'] as const;

const typing = (): boolean => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
};

// After a spell without input, puts one class on <body>; CSS (index.css,
// "Idle fade") then fades every overlay except the globe and the Breaking
// strip, which glides up to the top; the globe hears IDLE_EVENT and eases to
// the middle of the window.
// Any input removes it at once. Never fades while `blocked` (country panel,
// rail drawer…), while an Escape-closable overlay is open, or while typing.
export function useIdleFade(blocked: boolean, ms: number = IDLE_FADE_MS): void {
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;

  useEffect(() => {
    const body = document.body;
    const set = (idle: boolean) => {
      if (body.classList.contains(CLASS) === idle) return;
      body.classList.toggle(CLASS, idle);
      window.dispatchEvent(new CustomEvent(IDLE_EVENT, { detail: idle }));
    };
    let timer = 0;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, ms);
    };
    const check = () => {
      if (blockedRef.current || anyOverlayOpen() || typing()) {
        arm();
        return;
      }
      set(true);
    };
    const wake = () => {
      set(false);
      arm();
    };
    for (const e of EVENTS) window.addEventListener(e, wake, { capture: true, passive: true });
    arm();
    return () => {
      window.clearTimeout(timer);
      for (const e of EVENTS) window.removeEventListener(e, wake, { capture: true });
      set(false);
    };
  }, [ms]);

  // Something opened without input (e.g. a country panel from a link): show the UI.
  useEffect(() => {
    if (blocked && document.body.classList.contains(CLASS)) {
      document.body.classList.remove(CLASS);
      window.dispatchEvent(new CustomEvent(IDLE_EVENT, { detail: false }));
    }
  }, [blocked]);
}
