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
// Results built while some of their requests failed: kept only briefly, like a failure.
const partial = new WeakSet<object>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const p = fn()
    .then((v) => {
      // Don't pin failures for the full TTL — retry after 5 minutes.
      if (v != null && !(typeof v === 'object' && partial.has(v as object))) cache.set(key, { at: Date.now(), v });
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
  // The public endpoint times out or rate-limits now and then: one retry.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 3000));
    const json = await getJson<{ results: { bindings: SparqlRow[] } }>(
      url,
      { headers: { Accept: 'application/sparql-results+json' } },
      30000,
    );
    if (json) return json.results.bindings;
  }
  console.warn(`[wikidata] query failed twice: ${query.replace(/\s+/g, ' ').trim().slice(0, 90)}…`);
  return null;
}

// Government results whose party lookup failed (not "no data", an actual
// failed request): cached briefly instead of for 12 hours.
const PARTIAL = new WeakSet<object>();

// Label languages, in order. Many people (e.g. new office-holders) only have a
// "mul" (multilingual) label, so English alone can leave a bare Q-id as the name.
const LABEL_LANGS = 'en,mul,de,fr,es,it,pt,nl,sv,pl,cs,hr,sl,ro,tr,id';

const qid = (uri?: string) => (uri ? uri.split('/').pop()! : '');
const img = (uri?: string) => (uri ? `${uri.replace(/^http:/, 'https:')}?width=120` : null);

export interface Leader {
  name: string;
  office: string;
  photo: string | null;
  wikidata: string;
  /** Holds the office in an acting / interim capacity. */
  acting?: boolean;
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
  /** Set when the country has no political parties in this chamber (curated list below). */
  nonpartisan?: boolean;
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
    SELECT ?c ?govLabel ?hos ?hosLabel ?hosImg ?hosOffice ?hosOfficeLabel ?hosOwn ?hog ?hogLabel ?hogImg ?hogOffice ?hogOfficeLabel ?hogOwn
           ?capLabel ?capCoord ?leg ?legLabel WHERE {
      ?c wdt:P298 "${iso}" .
      OPTIONAL { ?c p:P122 ?govSt . ?govSt ps:P122 ?gov . FILTER NOT EXISTS { ?govSt pq:P582 ?govEnd } }
      OPTIONAL { ?c wdt:P35 ?hos . OPTIONAL { ?hos wdt:P18 ?hosImg } }
      OPTIONAL { ?c wdt:P1906 ?hosOffice . BIND(EXISTS { ?hosOffice wdt:P1001|wdt:P17 ?c } AS ?hosOwn) }
      OPTIONAL { ?c wdt:P6 ?hog . OPTIONAL { ?hog wdt:P18 ?hogImg } }
      OPTIONAL { ?c wdt:P1313 ?hogOffice . BIND(EXISTS { ?hogOffice wdt:P1001|wdt:P17 ?c } AS ?hogOwn) }
      OPTIONAL { ?c wdt:P36 ?cap . OPTIONAL { ?cap wdt:P625 ?capCoord } }
      OPTIONAL { ?c wdt:P194 ?leg }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGS}". }
    } LIMIT 60`);
  if (!base || base.length === 0) return null;
  const r0 = base[0];
  const system = [...new Set(base.map((r) => r.govLabel?.value).filter(Boolean) as string[])].slice(0, 3);

  // Fallback when the statement-level lookup fails: the country's best-rank value.
  const truthy = (k: 'hos' | 'hog'): Leader | null => {
    const r = base.find((x) => x[k]);
    if (!r) return null;
    const office = r[`${k}OfficeLabel`]?.value ?? (k === 'hos' ? 'Head of state' : 'Head of government');
    return {
      name: r[`${k}Label`]?.value ?? '',
      office,
      photo: img(base.find((x) => x[k]?.value === r[k]?.value && x[`${k}Img`])?.[`${k}Img`]?.value),
      wikidata: qid(r[k]?.value),
      ...(ACTING_LABEL.test(office) ? { acting: true } : {}),
    };
  };
  const offices = {
    hos: base.find((x) => x.hosOffice),
    hog: base.find((x) => x.hogOffice),
  };
  const current = await fetchLeaders(qid(r0.c?.value), {
    hos: offices.hos?.hosOwn?.value === 'true' ? qid(offices.hos.hosOffice?.value) : null,
    hog: offices.hog?.hogOwn?.value === 'true' ? qid(offices.hog.hogOffice?.value) : null,
  });
  const leader = (k: 'hos' | 'hog'): Leader | null => {
    const c = current?.[k];
    if (!c) return truthy(k);
    const office = offices[k]?.[`${k}OfficeLabel`]?.value ?? (k === 'hos' ? 'Head of state' : 'Head of government');
    return { name: c.name, office, photo: c.photo, wikidata: c.id, ...(c.acting || ACTING_LABEL.test(office) ? { acting: true } : {}) };
  };

  const capRow = base.find((r) => r.capCoord) ?? base.find((r) => r.capLabel);
  const capPoint = parsePoint(capRow?.capCoord?.value);
  const capital = capRow?.capLabel && capPoint ? { name: capRow.capLabel.value, ...capPoint } : null;

  let legislature: Government['legislature'] = null;
  let partialGov = false;
  const legs = new Map<string, string>();
  for (const r of base) if (r.leg) legs.set(qid(r.leg.value), r.legLabel?.value ?? '');
  if (legs.size) {
    const ids = [...legs.keys()].slice(0, 4);
    const chambers = await fetchChambers(ids);
    if (NONPARTISAN.has(iso3)) for (const c of chambers) c.nonpartisan = true;
    if (PARTIAL.has(chambers)) partialGov = true;
    // One listed body (e.g. "Austrian Parliament") names the whole thing; with
    // several (e.g. Bundestag + Bundesrat) they are the chambers themselves.
    const name = legs.size === 1 ? [...legs.values()][0] : 'Parliament';
    legislature = { name, chambers };
  }

  const gov: Government = {
    system,
    headOfState: leader('hos'),
    headOfGovernment: leader('hog'),
    capital,
    legislature,
    wikidata: qid(r0.c?.value),
  };
  if (partialGov) PARTIAL.add(gov);
  return gov;
}

// Wikidata's "acting" item, used as a qualifier value (P805 statement is
// subject of, P1552 has characteristic, P5102 nature of statement).
const ACTING = 'Q4676846';
const ACTING_LABEL = /\b(?:acting|interim)\b/i;

interface Holder {
  id: string;
  name: string;
  photo: string | null;
  start: number; // 0 = undated
  preferred: boolean;
  acting: boolean;
}

/**
 * Current head of state / government. Countries' own P35/P6 statements go
 * stale (Sudan's still names Abdalla Hamdok, preferred, no end date, from
 * 2019), so the office's own officeholder (P1308) statements are read too.
 * Country statement: preferred rank first, then the latest start. Office side:
 * the latest dated start. Whichever started later wins. Ended statements and
 * dead people never count. Uses the entity API (two small requests), not the
 * query service: the equivalent SPARQL times out.
 */
type Claim = {
  rank: string;
  mainsnak: { datavalue?: { value: any } };
  qualifiers?: Record<string, { datavalue?: { value: any } }[]>;
};
type Entity = { claims?: Record<string, Claim[]>; labels?: Record<string, { value: string }> };
async function entities(ids: string[], props: string): Promise<Record<string, Entity> | null> {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return {};
  const url =
    `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=${props}` +
    `&languages=${LABEL_LANGS.replace(/,/g, '|')}&ids=${list.slice(0, 50).join('|')}`;
  const j = await getJson<{ entities?: Record<string, Entity> }>(url, {}, 15000);
  return j?.entities ?? null;
}
const qualIds = (c: Claim, p: string) => (c.qualifiers?.[p] ?? []).map((q) => q.datavalue?.value?.id).filter(Boolean);
const qualTime = (c: Claim, p: string) => {
  const t = c.qualifiers?.[p]?.[0]?.datavalue?.value?.time as string | undefined;
  return t ? Date.parse(t.replace(/^\+/, '').replace(/-00/g, '-01')) || 0 : 0;
};

async function fetchLeaders(
  country: string,
  office: { hos: string | null; hog: string | null },
): Promise<Record<'hos' | 'hog', Holder | null> | null> {
  if (!country) return null;
  const top = await entities([country, office.hos ?? '', office.hog ?? ''], 'claims');
  if (!top) return null;
  type Cand = { id: string; start: number; preferred: boolean; acting: boolean };
  const cands = (claims: Claim[] | undefined): Cand[] =>
    (claims ?? [])
      .filter((c) => c.rank !== 'deprecated' && !c.qualifiers?.P582 && c.mainsnak.datavalue?.value?.id)
      .map((c) => ({
        id: c.mainsnak.datavalue!.value.id as string,
        start: qualTime(c, 'P580'),
        preferred: c.rank === 'preferred',
        acting: ['P805', 'P1552', 'P5102'].some((p) => qualIds(c, p).includes(ACTING)),
      }));
  const own = {
    hos: cands(top[country]?.claims?.P35),
    hog: cands(top[country]?.claims?.P6),
  };
  const held = {
    hos: office.hos ? cands(top[office.hos]?.claims?.P1308) : [],
    hog: office.hog ? cands(top[office.hog]?.claims?.P1308) : [],
  };
  // People whose own "position held" (P39) is the office, still open: often
  // the only place a new holder appears (Sudan's PM since May 2025). A plain
  // query per office is fast; joined with the rest it times out.
  const offices = (['hos', 'hog'] as const).filter((k) => office[k]);
  if (offices.length) {
    const rows = await sparql(`
      SELECT ?office ?p ?start ?rank ?acting WHERE {
        VALUES ?office { ${offices.map((k) => `wd:${office[k]}`).join(' ')} }
        ?p p:P39 ?st . ?st ps:P39 ?office ; wikibase:rank ?rank .
        FILTER NOT EXISTS { ?st pq:P582 ?end }
        OPTIONAL { ?st pq:P580 ?start }
        OPTIONAL { ?st pq:P805|pq:P1552|pq:P5102 ?q . FILTER(?q = wd:${ACTING}) BIND(true AS ?acting) }
      }`);
    for (const r of rows ?? []) {
      const k = offices.find((x) => office[x] === qid(r.office?.value));
      if (!k || (r.rank?.value ?? '').endsWith('DeprecatedRank')) continue;
      held[k].push({
        id: qid(r.p?.value),
        start: r.start ? Date.parse(r.start.value) || 0 : 0,
        preferred: (r.rank?.value ?? '').endsWith('PreferredRank'),
        acting: r.acting?.value === 'true',
      });
    }
  }
  const people = await entities(
    [...own.hos, ...own.hog, ...held.hos, ...held.hog].map((c) => c.id),
    'labels|claims',
  );
  if (!people) return null;
  const alive = (c: Cand) => !people[c.id]?.claims?.P570;
  const holder = (c: Cand | undefined): Holder | null => {
    if (!c) return null;
    const e = people[c.id];
    const name = LABEL_LANGS.split(',').map((l) => e?.labels?.[l]?.value).find(Boolean) ?? c.id;
    const file = e?.claims?.P18?.[0]?.mainsnak.datavalue?.value as string | undefined;
    return {
      id: c.id,
      name,
      photo: file ? img(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}`) : null,
      start: c.start,
      preferred: c.preferred,
      acting: c.acting,
    };
  };
  const choose = (k: 'hos' | 'hog'): Holder | null => {
    const a = own[k].filter(alive).sort((x, y) => Number(y.preferred) - Number(x.preferred) || y.start - x.start)[0];
    const b = held[k].filter(alive).filter((c) => c.start > 0).sort((x, y) => y.start - x.start)[0];
    return holder(b && (!a || b.start > a.start) ? b : a);
  };
  return { hos: choose('hos'), hog: choose('hog') };
}

// Countries whose national legislature has no political parties (parties are
// banned or do not exist; members are appointed or stand as individuals).
// Curated, because Wikidata has no reliable "nonpartisan legislature" flag.
const NONPARTISAN = new Set(['SAU', 'ARE', 'OMN', 'QAT', 'KWT', 'BRN', 'SWZ', 'PLW', 'FSM', 'TUV', 'NRU']);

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
      SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGS}". }
    }`);
  if (!rows) {
    // The chamber query itself failed: an empty list, retried soon (see PARTIAL).
    const none: Chamber[] = [];
    PARTIAL.add(none);
    return none;
  }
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
  if (chambers[0]?.seats) {
    const parties = await fetchParties(chambers[0].wikidata, chambers[0].seats);
    if (parties) chambers[0].parties = parties;
    else PARTIAL.add(chambers);
  }
  return chambers;
}

const STALE_MS = 5.5 * 365 * 86400 * 1000;

/** Party seats, [] when the data is missing or doesn't add up, null when the query failed. */
async function fetchParties(chamberId: string, total: number): Promise<Party[] | null> {
  // Seat statements on each party (P1410) qualified with this chamber. Wikidata
  // keeps every past term's count too, so pick the current one per party:
  // deprecated statements are skipped; when statements name a legislative term
  // (P2937), only the newest term counts; otherwise preferred rank wins, then
  // the latest date.
  const rows = await sparql(`
    SELECT ?party ?partyLabel ?seats ?color ?when ?end ?rank ?term ?termStart WHERE {
      ?party p:P1410 ?st .
      ?st ps:P1410 ?seats ; ?q wd:${chamberId} ; wikibase:rank ?rank .
      FILTER(?rank != wikibase:DeprecatedRank)
      OPTIONAL { ?st pq:P585 ?t1 } OPTIONAL { ?st pq:P580 ?t2 }
      BIND(COALESCE(?t1, ?t2) AS ?when)
      OPTIONAL { ?st pq:P582 ?end }
      OPTIONAL { ?st pq:P2937 ?term . OPTIONAL { ?term wdt:P580 ?termStart } }
      ?party wdt:P31/wdt:P279* wd:Q7278 .
      OPTIONAL { ?party wdt:P465 ?color }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGS}". }
    }`);
  if (!rows) return null;
  interface Stmt {
    party: string;
    name: string;
    seats: number;
    color: string;
    when: number;
    preferred: boolean;
    term: string;
    termStart: number;
  }
  const stmts: Stmt[] = rows
    .filter((r) => !r.end)
    .map((r) => ({
      party: qid(r.party?.value),
      name: r.partyLabel?.value ?? '',
      seats: Math.round(Number(r.seats?.value ?? 0)),
      color: r.color ? `#${r.color.value}` : '',
      when: r.when ? Date.parse(r.when.value) || 0 : 0,
      preferred: (r.rank?.value ?? '').endsWith('PreferredRank'),
      term: qid(r.term?.value),
      termStart: r.termStart ? Date.parse(r.termStart.value) || 0 : 0,
    }));

  // Newest legislative term any statement names, if any do.
  const current = stmts.reduce<Stmt | null>((b, s) => (s.term && (!b || s.termStart > b.termStart) ? s : b), null);
  const better = (a: Stmt, b: Stmt) =>
    Number(b.preferred) - Number(a.preferred) || b.when - a.when || b.termStart - a.termStart;

  const byParty = new Map<string, Stmt[]>();
  for (const st of stmts) byParty.set(st.party, [...(byParty.get(st.party) ?? []), st]);
  const pick = (useTerm: boolean): Stmt[] => {
    const out: Stmt[] = [];
    for (const list of byParty.values()) {
      let pool = list;
      if (useTerm && current) {
        const inTerm = list.filter((s) => s.term === current.term);
        // A party with no statement for the current term only counts through a
        // preferred, term-less statement that isn't dated before the term began.
        pool = inTerm.length
          ? inTerm
          : list.filter((s) => s.preferred && !s.term && (!s.when || s.when >= current.termStart));
      }
      const best = [...pool].sort(better)[0];
      if (best && best.seats > 0) out.push(best);
    }
    return out;
  };

  // Term-based selection where the data supports it, otherwise rank/date only.
  // Stale or partial data that doesn't add up to the chamber is worse than none.
  const sumOf = (ps: Stmt[]) => ps.reduce((n, p) => n + p.seats, 0);
  const fits = (ps: Stmt[]) => sumOf(ps) >= total * 0.6 && sumOf(ps) <= total * 1.1;
  const chosen = (current ? [pick(true), pick(false)] : [pick(false)]).find(fits);
  if (!chosen) return [];
  // When most of the dated seats are older than any normal legislative term,
  // the figures are from a previous parliament that nobody has updated (e.g. the
  // UK Commons still at its 2019 result). Undated statements don't count either way.
  const dateOf = (p: Stmt) => Math.max(p.when, p.termStart);
  const dated = chosen.filter((p) => dateOf(p) > 0);
  const staleSeats = sumOf(dated.filter((p) => Date.now() - dateOf(p) > STALE_MS));
  if (dated.length && staleSeats > sumOf(dated) / 2) return [];
  const parties = [...chosen].sort((a, b) => b.seats - a.seats);
  return parties.map(({ name, seats, color }) => ({ name, seats, color }));
}

const GOV_TTL = 12 * 3600 * 1000;
export async function getGovernment(iso3: string) {
  const key = `gov:${iso3}`;
  const g = await cached(key, GOV_TTL, () => fetchGovernment(iso3));
  // A failed party lookup is retried after 10 minutes rather than 12 hours.
  if (g && PARTIAL.has(g)) {
    const hit = cache.get(key);
    if (hit && hit.v === g) hit.at = Math.min(hit.at, Date.now() - GOV_TTL + 10 * 60 * 1000);
  }
  return g;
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
    const wbCode = iso3 === 'UNK' ? 'XKX' : iso3; // Kosovo: the World Bank uses XKX
    let failed = false;
    await Promise.all(
      Object.entries(WB).map(async ([k, code]) => {
        const j = await getJson<[unknown, { value: number | null; date: string }[] | null]>(
          `https://api.worldbank.org/v2/country/${wbCode}/indicator/${code}?format=json&mrnev=1`,
        );
        if (j == null) failed = true;
        const row = Array.isArray(j) ? j[1]?.[0] : undefined;
        // Skip figures too old to be meaningful (some series stop decades ago).
        const fresh = row && Number(row.date) >= new Date().getUTCFullYear() - 8;
        if (row && fresh && typeof row.value === 'number') out[k as keyof typeof WB] = { value: row.value, year: row.date };
      }),
    );
    if (!Object.keys(out).length) return null;
    if (failed) partial.add(out);
    return out;
  });
}
