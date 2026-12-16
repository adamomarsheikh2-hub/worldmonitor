import { useLayoutEffect, type RefObject } from 'react';

/** Steps of decluttering in index.css ("Top bar fit"), least important first. */
const MAX_LEVEL = 13;

// Keeps the top bar on its row(s) without overlaps. What fits depends on the
// window, the language and the live badges, so it is measured rather than
// guessed from the window width: data-fit on the bar gets one more step at a
// time (each hides or shortens something) until the middle group fits between
// its neighbours.
export function useBarFit(bar: RefObject<HTMLElement>, mid: RefObject<HTMLElement>, deps: unknown[]): void {
  useLayoutEffect(() => {
    const b = bar.current;
    const m = mid.current;
    if (!b || !m) return;
    const fits = () => {
      // Boxes of the children themselves, so an open popover doesn't count.
      const inside = (parent: HTMLElement, vertical: boolean) => {
        const r = parent.getBoundingClientRect();
        return [...parent.children].every((c) => {
          const k = c.getBoundingClientRect();
          if (!k.width || getComputedStyle(c).position === 'absolute') return true;
          return k.left >= r.left - 1 && k.right <= r.right + 1 && (!vertical || (k.top >= r.top - 1 && k.bottom <= r.bottom + 1));
        });
      };
      return inside(b, true) && inside(m, false);
    };
    const fit = () => {
      const steps: number[] = [];
      for (let l = 0; l <= MAX_LEVEL; l++) {
        if (l) steps.push(l);
        b.dataset.fit = steps.join(' ');
        if (fits()) return;
      }
    };
    fit();
    // Window, badges (counts, tension) and late fonts all show up as a resize.
    // Refit on the next frame: resizing the bar inside the callback would make
    // the browser report a "ResizeObserver loop" error.
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    });
    for (const el of [b, ...b.children]) ro.observe(el);
    void document.fonts?.ready.then(fit);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
