// Access to the app's persistent key/value store from the world modules.
// Falls back to memory until the store is bound (or if it fails).
import type { Store } from '../store';

let store: Store | null = null;
const memory = new Map<string, { value: unknown; updatedAt: number }>();

export function bindStore(s: Store): void {
  store = s;
}

export async function kvGet<T>(key: string): Promise<{ value: T; updatedAt: number } | null> {
  try {
    if (store) return await store.getKV<T>(key);
  } catch (err) {
    console.error('[kv] get failed', (err as Error).message);
  }
  return (memory.get(key) as { value: T; updatedAt: number } | undefined) ?? null;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  memory.set(key, { value, updatedAt: Date.now() });
  try {
    if (store) await store.setKV(key, value);
  } catch (err) {
    console.error('[kv] set failed', (err as Error).message);
  }
}
