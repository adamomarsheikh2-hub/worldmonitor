// The in-page reader popup's state. Links never leave the site (it also runs
// fullscreen on a touchscreen without browser buttons): every source opens here.
// A module store, so any component can open it without a provider.
import { useSyncExternalStore } from 'react';

export interface ReaderTarget {
  url: string;
  title: string;
  /** Publisher, or the name of the site for non-news pages. */
  source?: string;
  publishedMs?: number | null;
  /** 'page' = a reference page (Wikidata, MarineTraffic…), not a news story. */
  kind?: 'news' | 'page';
  /** Other outlets already known to carry the story (the server adds those it finds). */
  outlets?: { title: string; url: string | null; source: string; publishedMs: number }[];
}

let stack: readonly ReaderTarget[] = [];
const subs = new Set<() => void>();
const set = (s: readonly ReaderTarget[]) => {
  stack = s;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** Only plain web addresses open; anything else in a feed is ignored. */
export const isWebUrl = (u: string | null | undefined): u is string => !!u && /^https?:\/\//i.test(u);

export function openReader(target: ReaderTarget): void {
  if (isWebUrl(target.url)) set([target]);
}
/** From inside the popup (another outlet): the Back button returns. */
export function pushReader(target: ReaderTarget): void {
  if (isWebUrl(target.url)) set([...stack, target]);
}
export const backReader = (): void => set(stack.slice(0, -1));
export const closeReader = (): void => set([]);
export const useReader = (): readonly ReaderTarget[] => useSyncExternalStore(subscribe, () => stack);
