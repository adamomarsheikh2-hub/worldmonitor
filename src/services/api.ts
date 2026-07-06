// Frontend API client — the single seam between the app and the backend.
// Today it only covers the persisted "My List". When real data sources are
// added later, their endpoints (e.g. getCountries / getNews) belong here too.

const BASE = '/api';

export interface ListMaps {
  saved: Record<string, true>;
  prio: Record<string, true>;
  notes: Record<string, string>;
}

export interface MarkPatch {
  saved?: boolean;
  prio?: boolean;
  note?: string | null;
}

/** Load the persisted My List (bookmarks + high-priority + notes). */
export async function getList(): Promise<ListMaps> {
  const res = await fetch(`${BASE}/list`);
  if (!res.ok) throw new Error(`GET /list ${res.status}`);
  return (await res.json()) as ListMaps;
}

/** Upsert a single item's marks; returns the full, updated maps. */
export async function setMark(id: string, patch: MarkPatch): Promise<ListMaps> {
  const res = await fetch(`${BASE}/list/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`PATCH /list ${res.status}`);
  return (await res.json()) as ListMaps;
}
