// Client for GET /api/reader and /api/frame (server/src/world/reader.ts).
export interface ReaderInfo {
  excerpt: string | null;
  ai: { text: string; model: string | null; basis: 'article' | 'feed-summary'; generatedMs: number } | null;
  outlets: { title: string; url: string; source: string; publishedMs: number }[];
}

export interface FrameInfo {
  frame: 'yes' | 'no' | 'unknown';
  url: string;
}

async function get<T>(path: string, url: string): Promise<T> {
  const res = await fetch(`/api/${path}?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return (await res.json()) as T;
}

export const getReaderInfo = (url: string) => get<ReaderInfo>('reader', url);
export const getFrameInfo = (url: string) => get<FrameInfo>('frame', url);
