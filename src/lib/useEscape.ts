import { useEffect, useRef } from 'react';

// Escape closes the topmost open overlay only. Each open overlay registers with
// a layer number matching its stacking order; one window listener (capture
// phase, so it runs before the country panel's own Escape handler) closes the
// highest one and stops the event.
export const ESC_LAYER = { intel: 20, list: 25, news: 30, layer: 35, stock: 40 } as const;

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
