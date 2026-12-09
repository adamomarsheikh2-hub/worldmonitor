// Cross-tab sync: the globe page announces the selected country so a news
// terminal open in another tab or window can follow it.
const CHANNEL = 'worldmonitor-sync';
const LS_KEY = 'wmSelected';

export interface SyncMessage {
  type: 'select';
  iso3: string | null;
}

let bc: BroadcastChannel | null = null;
function channel(): BroadcastChannel | null {
  if (bc) return bc;
  try {
    bc = new BroadcastChannel(CHANNEL);
  } catch {
    bc = null;
  }
  return bc;
}

export function announceSelection(iso3: string | null): void {
  try {
    localStorage.setItem(LS_KEY, iso3 ?? '');
  } catch {
    /* ignore */
  }
  channel()?.postMessage({ type: 'select', iso3 } satisfies SyncMessage);
}

/** Last country selected on the globe (any tab). */
export function lastSelection(): string | null {
  try {
    return localStorage.getItem(LS_KEY) || null;
  } catch {
    return null;
  }
}

export function onSelection(cb: (iso3: string | null) => void): () => void {
  const ch = channel();
  const onMsg = (e: MessageEvent<SyncMessage>) => {
    if (e.data?.type === 'select') cb(e.data.iso3);
  };
  // Fallback for browsers without BroadcastChannel.
  const onStorage = (e: StorageEvent) => {
    if (e.key === LS_KEY) cb(e.newValue || null);
  };
  ch?.addEventListener('message', onMsg);
  if (!ch) window.addEventListener('storage', onStorage);
  return () => {
    ch?.removeEventListener('message', onMsg);
    if (!ch) window.removeEventListener('storage', onStorage);
  };
}
