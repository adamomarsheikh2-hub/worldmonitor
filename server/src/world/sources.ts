// Keyless reference sources for the country panel:
//   • Wikidata  — government system, head of state / government (with photos),
//                 capital + coordinates, legislature chambers and party seats
//   • Open-Meteo — capital weather (current + 5-day) and the capital's timezone
//   • open.er-api — USD exchange rates
//   • World Bank — population, GDP, growth, inflation, debt, military spend
// Every fetch is cached and fails soft (null), so one dead source never blanks
// the panel.

const UA = 'worldmonitor/1.0 (open-source country dashboard)';

// ---- tiny TTL cache --------------------------------------------------------
const cache = new Map<string, { at: number; v: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const p = fn()
    .then((v) => {
      // Don't pin failures for the full TTL — retry after 5 minutes.
      if (v != null) cache.set(key, { at: Date.now(), v });
      else cache.set(key, { at: Date.now() - ttlMs + 5 * 60 * 1000, v });
      return v;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function getJson<T>(url: string, init: RequestInit = {}, timeoutMs = 20000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { 'User-Agent': UA, ...(init.headers ?? {}) },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---- Wikidata --------------------------------------------------------------
interface SparqlRow {
  [k: string]: { value: string } | undefined;
}
async function sparql(query: string): Promise<SparqlRow[] | null> {
  const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`;
  const json = await getJson<{ results: { bindings: SparqlRow[] } }>(
    url,
    { headers: { Accept: 'application/sparql-results+json' } },
    30000,
  );
  return json?.results.bindings ?? null;
}

const qid = (uri?: string) => (uri ? uri.split('/').pop()! : '');
const img = (uri?: string) => (uri ? `${uri.replace(/^http:/, 'https:')}?width=120` : null);

export interface Leader {
  name: string;
  office: string;
  photo: string | null;
  wikidata: string;
}
export interface Party {
  name: string;
  seats: number;
  color: string;
}
export interface Chamber {
  name: string;
  seats: number | null;
  parties: Party[];
  wikidata: string;
}
export interface Government {
  system: string[];
  headOfState: Leader | null;
  headOfGovernment: Leader | null;
  capital: { name: string; lat: number; lon: number } | null;
  legislature: { name: string; chambers: Chamber[] } | null;
  wikidata: string;
}

function parsePoint(wkt?: string): { lat: number; lon: number } | null {
  const m = wkt?.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
}

async function fetchGovernment(iso3: string): Promise<Government | null> {
  const iso = iso3.replace(/[^A-Z]/g, '');
  const base = await sparql(`
    SELECT ?c ?govLabel ?hos ?hosLabel ?hosImg ?hosOfficeLabel ?hog ?hogLabel ?hogImg ?hogOfficeLabel
           ?capLabel ?capCoord ?leg ?legLabel WHERE {
      ?c wdt:P298 "${iso}" .
      OPTIONAL { ?c wdt:P122 ?gov }
      OPTIONAL { ?c wdt:P35 ?hos . OPTIONAL { ?hos wdt:P18 ?hosImg } }
      OPTIONAL { ?c wdt:P1906 ?hosOffice }
      OPTIONAL { ?c wdt:P6 ?hog . OPTIONAL { ?hog wdt:P18 ?hogImg } }
      OPTIONAL { ?c wdt:P1313 ?hogOffice }
      OPTIONAL { ?c wdt:P36 ?cap . OPTIONAL { ?cap wdt:P625 ?capCoord } }
      OPTIONAL { ?c wdt:P194 ?leg }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT 60`);
  if (!base || base.length === 0) return null;
  const r0 = base[0];
  const system = [...new Set(base.map((r) => r.govLabel?.value).filter(Boolean) as string[])].slice(0, 3);

  const leader = (k: 'hos' | 'hog'): Leader | null => {
    const r = base.find((x) => x[k]);
    if (!r) return null;
    return {
      name: r[`${k}Label`]?.value ?? '',
      office: r[`${k}OfficeLabel`]?.value ?? (k === 'hos' ? 'Head of state' : 'Head of government'),
      photo: img(base.find((x) => x[k]?.value === r[k]?.value && x[`${k}Img`])?.[`${k}Img`]?.value),
      wikidata: qid(r[k]?.value),
    };
  };

  const capRow = base.find((r) => r.capCoord) ?? base.find((r) => r.capLabel);
  const capPoint = parsePoint(capRow?.capCoord?.value);
  const capital = capRow?.capLabel && capPoint ? { name: capRow.capLabel.value, ...capPoint } : null;

  let legislature: Government['legislature'] = null;
  const legs = new Map<string, string>();
  for (const r of base) if (r.leg) legs.set(qid(r.leg.value), r.legLabel?.value ?? '');
  if (legs.size) {
    const ids = [...legs.keys()].slice(0, 4);
    const chambers = await fetchChambers(ids);
    // One listed body (e.g. "Austrian Parliament") names the whole thing; with
    // several (e.g. Bundestag + Bundesrat) they are the chambers themselves.
    const name = legs.size === 1 ? [...legs.values()][0] : 'Parliament';
    legislature = { name, chambers };
  }

  return {
    system,
    headOfState: leader('hos'),
    headOfGovernment: leader('hog'),
    capital,
    legislature,
    wikidata: qid(r0.c?.value),
  };
}

async function fetchChambers(legIds: string[]): Promise<Chamber[]> {
  const values = legIds.map((id) => `wd:${id}`).join(' ');
  const pairs = legIds.map((id) => `(wd:${id} wd:${id})`).join(' ');
  // Candidates: each listed legislature, plus any parts of it that are actual
  // legislative houses (has-part also lists libraries, member roles, etc.).
  const rows = await sparql(`
    SELECT ?leg ?ch ?chLabel ?seats ?lower WHERE {
      VALUES ?leg { ${values} }
      { ?leg wdt:P527 ?ch . ?ch wdt:P31/wdt:P279* wd:Q10553309 . }
      UNION { VALUES (?leg ?ch) { ${pairs} } }
      OPTIONAL { ?ch wdt:P1342 ?seats }
      OPTIONAL { ?ch wdt:P31 ?lowerT . FILTER(?lowerT = wd:Q375928) BIND(true AS ?lower) }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    }`);
  if (!rows) return [];
  const byId = new Map<string, Chamber & { lower: boolean; parent: string }>();
  const hasParts = new Set<string>();
  for (const r of rows) {
    const id = qid(r.ch?.value);
    const parent = qid(r.leg?.value);
    if (!id) continue;
    if (id !== parent) hasParts.add(parent);
    const seats = r.seats ? Math.round(Number(r.seats.value)) : null;
    const prev = byId.get(id);
    if (!prev || (seats ?? 0) > (prev.seats ?? 0)) {
      byId.set(id, { name: r.chLabel?.value ?? '', seats, parties: [], wikidata: id, lower: !!r.lower, parent });
    }
  }
  // A bicameral parliament lists itself + its chambers; keep just the chambers.
  let all = [...byId.values()].filter((c) => !hasParts.has(c.wikidata));
  const withSeats = all.filter((c) => c.seats);
  if (withSeats.length) all = withSeats;
  // Lower house first, then by size.
  const LOWER_NAME = /commons|representatives|national assembly|lok sabha|duma|bundestag|deputies|lower/i;
  const isLower = (c: { lower: boolean; name: string }) => c.lower || LOWER_NAME.test(c.name);
  all.sort((a, b) => Number(isLower(b)) - Number(isLower(a)) || (b.seats ?? 0) - (a.seats ?? 0));
  const chambers: Chamber[] = all.slice(0, 2).map(({ name, seats, parties, wikidata }) => ({ name, seats, parties, wikidata }));
  // Party composition for the largest chamber (best effort — Wikidata coverage varies).
  if (chambers[0]?.seats) chambers[0].parties = await fetchParties(chambers[0].wikidata, chambers[0].seats);
  return chambers;
}

async function fetchParties(chamberId: string, total: number): Promise<Party[]> {
  const rows = await sparql(`
    SELECT ?party ?partyLabel ?seats ?color ?when ?end WHERE {
      ?party p:P1410 ?st .
      ?st ps:P1410 ?seats ; ?q wd:${chamberId} .
      OPTIONAL { ?st pq:P585 ?t1 } OPTIONAL { ?st pq:P580 ?t2 }
      BIND(COALESCE(?t1, ?t2) AS ?when)
      OPTIONAL { ?st pq:P582 ?end }
      ?party wdt:P31/wdt:P279* wd:Q7278 .
      OPTIONAL { ?party wdt:P465 ?color }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    }`);
  if (!rows) return [];
  const latest = new Map<string, { name: string; seats: number; color: string; when: number }>();
  for (const r of rows) {
    if (r.end) continue;
    const id = qid(r.party?.value);
    const seats = Math.round(Number(r.seats?.value ?? 0));
    const when = r.when ? Date.parse(r.when.value) || 0 : 0;
    const prev = latest.get(id);
    if (!prev || when > prev.when) {
      latest.set(id, {
        name: r.partyLabel?.value ?? '',
        seats,
        color: r.color ? `#${r.color.value}` : '',
        when,
      });
    }
  }
  const parties = [...latest.values()].filter((p) => p.seats > 0).sort((a, b) => b.seats - a.seats);
  const sum = parties.reduce((s, p) => s + p.seats, 0);
  // Stale or partial data that doesn't add up to the chamber is worse than none.
  if (sum < total * 0.6 || sum > total * 1.1) return [];
  return parties.map(({ name, seats, color }) => ({ name, seats, color }));
}

export function getGovernment(iso3: string) {
  return cached(`gov:${iso3}`, 12 * 3600 * 1000, () => fetchGovernment(iso3));
}

// ---- Open-Meteo --------------------------------------------------------------
export interface Weather {
  tempC: number;
  code: number;
  windKmh: number;
  windDir: number;
  humidity: number;
  precipMm: number;
  cloud: number;
  timezone: string;
  utcOffsetSec: number;
  daily: { date: string; code: number; max: number; min: number }[];
}

export function getWeather(lat: number, lon: number) {
  const key = `wx:${lat.toFixed(2)},${lon.toFixed(2)}`;
  return cached(key, 20 * 60 * 1000, async (): Promise<Weather | null> => {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5';
    const j = await getJson<{
      timezone: string;
      utc_offset_seconds: number;
      current: Record<string, number>;
      daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
    }>(url);
    if (!j?.current) return null;
    return {
      tempC: j.current.temperature_2m,
      code: j.current.weather_code,
      windKmh: j.current.wind_speed_10m,
      windDir: j.current.wind_direction_10m,
      humidity: j.current.relative_humidity_2m,
      precipMm: j.current.precipitation,
      cloud: j.current.cloud_cover,
      timezone: j.timezone,
      utcOffsetSec: j.utc_offset_seconds,
      daily: j.daily.time.map((d, i) => ({
        date: d,
        code: j.daily.weather_code[i],
        max: j.daily.temperature_2m_max[i],
        min: j.daily.temperature_2m_min[i],
      })),
    };
  });
}

// ---- FX ---------------------------------------------------------------------
export function getUsdRates() {
  return cached('fx:usd', 6 * 3600 * 1000, async () => {
    const j = await getJson<{ result: string; rates: Record<string, number>; time_last_update_unix: number }>(
      'https://open.er-api.com/v6/latest/USD',
    );
    return j?.result === 'success' ? { rates: j.rates, updatedAt: j.time_last_update_unix * 1000 } : null;
  });
}

// ---- World Bank ----------------------------------------------------------------
const WB: Record<string, string> = {
  population: 'SP.POP.TOTL',
  gdp: 'NY.GDP.MKTP.CD',
  gdpGrowth: 'NY.GDP.MKTP.KD.ZG',
  gdpPerCapita: 'NY.GDP.PCAP.CD',
  inflation: 'FP.CPI.TOTL.ZG',
  unemployment: 'SL.UEM.TOTL.ZS',
  debt: 'GC.DOD.TOTL.GD.ZS',
  military: 'MS.MIL.XPND.GD.ZS',
};
export type Indicators = Partial<Record<keyof typeof WB, { value: number; year: string }>>;

export function getIndicators(iso3: string) {
  return cached(`wb:${iso3}`, 24 * 3600 * 1000, async (): Promise<Indicators | null> => {
    const out: Indicators = {};
    await Promise.all(
      Object.entries(WB).map(async ([k, code]) => {
        const j = await getJson<[unknown, { value: number | null; date: string }[] | null]>(
          `https://api.worldbank.org/v2/country/${iso3}/indicator/${code}?format=json&mrnev=1`,
        );
        const row = Array.isArray(j) ? j[1]?.[0] : undefined;
        // Skip figures too old to be meaningful (some series stop decades ago).
        const fresh = row && Number(row.date) >= new Date().getUTCFullYear() - 8;
        if (row && fresh && typeof row.value === 'number') out[k as keyof typeof WB] = { value: row.value, year: row.date };
      }),
    );
    return Object.keys(out).length ? out : null;
  });
}
