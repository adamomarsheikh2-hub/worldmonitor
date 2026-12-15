import { useEffect, useRef } from 'react';
import { anyOverlayOpen } from './useEscape';

/** No pointer, key, wheel or touch input for this long fades the overlay UI. */
export const IDLE_FADE_MS = 30000;
const CLASS = 'ui-idle';
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'focusin'] as const;

const typing = (): boolean => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
};

// After a spell without input, puts one class on <body>; CSS (index.css,
// "Idle fade") then fades every overlay except the globe and the news ticker.
// Any input removes it at once. Never fades while `blocked` (country panel,
// rail drawer…), while an Escape-closable overlay is open, or while typing.
export function useIdleFade(blocked: boolean, ms: number = IDLE_FADE_MS): void {
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;

  useEffect(() => {
    const body = document.body;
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
      body.classList.add(CLASS);
    };
    const wake = () => {
      if (body.classList.contains(CLASS)) body.classList.remove(CLASS);
      arm();
    };
    for (const e of EVENTS) window.addEventListener(e, wake, { capture: true, passive: true });
    arm();
    return () => {
      window.clearTimeout(timer);
      for (const e of EVENTS) window.removeEventListener(e, wake, { capture: true });
      body.classList.remove(CLASS);
    };
  }, [ms]);

  // Something opened without input (e.g. a country panel from a link): show the UI.
  useEffect(() => {
    if (blocked) document.body.classList.remove(CLASS);
  }, [blocked]);
}
