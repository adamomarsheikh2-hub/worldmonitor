// Date parsing that never depends on the server's own time zone.

// ISO-style date/time with no zone: "2026-12-14", "2026-12-14 08:30:00", "2026-12-14T08:30".
const NAIVE_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/;

/** Parse a timestamp, treating an ISO date/time without a zone as UTC
 *  (Date.parse would read "2026-12-14T08:30" as server-local time).
 *  RFC 822 dates and ISO strings that carry a zone are parsed as given. NaN if unparseable. */
export function parseUtc(s: string | null | undefined): number {
  if (!s) return NaN;
  const t = String(s).trim();
  if (NAIVE_ISO.test(t)) return Date.parse(t.length === 10 ? `${t}T00:00:00Z` : `${t.replace(' ', 'T')}Z`);
  return Date.parse(t);
}
