import { useEffect, useRef, type RefObject } from 'react';

// Escape closes the topmost open overlay only. Each open overlay registers with
// a layer number matching its stacking order; one window listener (capture
// phase, so it runs before the country panel's own Escape handler) closes the
// highest one and stops the event.
export const ESC_LAYER = { chat: 15, intel: 20, list: 25, changes: 26, news: 30, layer: 35, stock: 40, reader: 50 } as const;

const open = new Map<number, { layer: number; fn: () => void }>();
let nextId = 1;
let listening = false;
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !open.size) return;
  let top: { layer: number; fn: () => void } | null = null;
  for (const o of open.values()) if (!top || o.layer > top.layer) top = o;
  e.stopImmediatePropagation();
  top!.fn();
}

/** True while any overlay that closes on Escape (chat, drawers, modals) is open. */
export function anyOverlayOpen(): boolean {
  return open.size > 0;
}

export function useEscape(active: boolean, layer: number, onEscape: () => void): void {
  const fn = useRef(onEscape);
  fn.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const id = nextId++;
    open.set(id, { layer, fn: () => fn.current() });
    if (!listening) {
      window.addEventListener('keydown', onKey, true);
      listening = true;
    }
    return () => {
      open.delete(id);
      if (!open.size && listening) {
        window.removeEventListener('keydown', onKey, true);
        listening = false;
      }
    };
  }, [active, layer]);
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Basic modal focus handling: move focus into the dialog when it opens (unless
// something inside already has it), keep Tab cycling inside it, and give focus
// back to whatever opened it on close. The dialog element needs tabIndex={-1}.
export function useDialogFocus(active: boolean, ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    const prev = document.activeElement as HTMLElement | null;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.offsetParent !== null);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const cur = document.activeElement;
      if (e.shiftKey && (cur === first || cur === el)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && cur === last) {
        e.preventDefault();
        first.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      if (prev && prev.isConnected && prev !== document.body) prev.focus({ preventScroll: true });
    };
  }, [active, ref]);
}
