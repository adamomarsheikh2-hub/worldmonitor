// Keyless reference sources for the country panel:
//   • Wikidata  — government system, head of state / government (with photos),
//                 capital + coordinates, legislature chambers and party seats
//   • Open-Meteo — capital weather (current + 5-day) and the capital's timezone
//   • open.er-api — USD exchange rates
//   • World Bank — population, GDP, growth, inflation, debt, military spend
// Every fetch is cached and fails soft (null), so one dead source never blanks
// the panel.

import { kvGet, kvSet } from './persist';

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
// The query service allows 5 queries at once per address; stay below that.
let sparqlFree = 3;
const sparqlWaiting: (() => void)[] = [];
async function sparql(query: string): Promise<SparqlRow[] | null> {
  if (sparqlFree > 0) sparqlFree--;
  else await new Promise<void>((go) => sparqlWaiting.push(go));
  try {
    return await runSparql(query);
  } finally {
    const next = sparqlWaiting.shift();
    if (next) next();
    else sparqlFree++;
  }
}
async function runSparql(query: string): Promise<SparqlRow[] | null> {
  const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`;
  // The public endpoint times out or rate-limits now and then: one retry.
  let why = '';
  let wait = 3;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, wait * 1000));
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' },
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) return ((await res.json()) as { results: { bindings: SparqlRow[] } }).results.bindings;
      why = `HTTP ${res.status}`;
      wait = Number(res.headers.get('retry-after')) || 3;
      if (wait > 60) break;
    } catch (e) {
      why = (e as Error).name;
    }
  }
  console.warn(`[wikidata] query failed (${why}): ${query.replace(/\s+/g, ' ').trim().slice(0, 90)}…`);
  return null;
}

// Government results whose party lookup failed (not "no data", an actual
// failed request): cached briefly instead of for 12 hours.
const PARTIAL = new WeakSet<object>();

// Label languages, in order. Many people (e.g. new office-holders) only have a
// "mul" (multilingual) label, so English alone can leave a bare Q-id as the name.
const LABEL_LANGS = 'en,mul,de,fr,es,it,pt,nl,sv,pl,cs,hr,sl,ro,tr,id';

/**
 * SPARQL for the German label of ?x as ?xDe; part of the same query, so no extra
 * request. Must stand where ?x is always bound (inside its own OPTIONAL):
 * unbound, it would match every label in Wikidata.
 */
const german = (v: string) => `OPTIONAL { ?${v} rdfs:label ?${v}De . FILTER(LANG(?${v}De) = "de") }`;
/** `{ key: label }` when there is one, so absent labels leave no empty field. */
const label = <K extends string>(k: K, v?: { value: string }) =>
  // Some offices carry the German title of a Wikipedia list ("Liste der Staatsoberhäupter …"), which is no title.
  (v?.value && !/^Liste /.test(v.value) ? { [k]: v.value } : {}) as { [P in K]?: string };

const qid = (uri?: string) => (uri ? uri.split('/').pop()! : '');
const img = (uri?: string) => (uri ? `${uri.replace(/^http:/, 'https:')}?width=120` : null);

// The UI shows official names in the visitor's language: `…De` fields hold
// Wikidata's own German label, and are absent when Wikidata has none (the UI then
// shows the English one). Nothing here is ever machine-translated.
export interface Leader {
  name: string;
  office: string;
  officeDe?: string;
  photo: string | null;
  wikidata: string;
  /** Holds the office in an acting / interim capacity. */
  acting?: boolean;
  /** Head of state or of government: the UI's generic German role when Wikidata has no German title. */
  role?: 'hos' | 'hog';
}
export interface Party {
  name: string;
  nameDe?: string;
  seats: number;
  color: string;
}
export interface Chamber {
  name: string;
  nameDe?: string;
  seats: number | null;
  parties: Party[];
  wikidata: string;
  /** Set when the country has no political parties in this chamber (curated list below). */
  nonpartisan?: boolean;
}
export interface Government {
  system: string[];
  /** Same order as `system`; an entry without a German label keeps the English one. */
  systemDe?: string[];
  headOfState: Leader | null;
  headOfGovernment: Leader | null;
  capital: { name: string; nameDe?: string; lat: number; lon: number } | null;
  legislature: { name: string; nameDe?: string; chambers: Chamber[] } | null;
  wikidata: string;
}

function parsePoint(wkt?: string): { lat: number; lon: number } | null {
  const m = wkt?.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
}

// Wikidata's ISO 3166-1 alpha-3 statement differs from our code for Kosovo.
const WIKIDATA_ISO3: Record<string, string> = { UNK: 'XKS' };
// NLD is the Kingdom (Q29999) on Wikidata; the parliament is listed on the Netherlands (Q55).
const LEGISLATURE_ITEM: Record<string, string> = { NLD: 'wd:Q55' };

/**
 * German office titles are gendered and Wikidata's labels are the male form, so a
 * woman would read "Präsident Maltas". For a holder whose Wikidata sex (P21) is
 * female, use the office's own German female form (P2521) when Wikidata has one,
 * otherwise the regular feminine of the title's head noun (Präsident → Präsidentin,
 * Französischer Staatspräsident → Französische Staatspräsidentin). Titles it
 * can't inflect safely keep Wikidata's label. One extra query, only when needed.
 */
async function germanForWomen(pairs: [Leader | null, string | undefined][]): Promise<void> {
  const todo = pairs.filter((p): p is [Leader, string | undefined] => !!p[0]?.wikidata && /^Q\d+$/.test(p[0].wikidata));
  if (!todo.length) return;
  const people = todo.map(([l]) => `wd:${l.wikidata}`).join(' ');
  const offices = todo.map(([, o]) => (o ? `wd:${qid(o)}` : '')).filter(Boolean).join(' ');
  const rows = await sparql(`
    SELECT ?x ?female ?formDe WHERE {
      { VALUES ?x { ${people} } ?x wdt:P21 wd:Q6581072 . BIND(true AS ?female) }
      ${offices ? `UNION { VALUES ?x { ${offices} } ?x wdt:P2521 ?formDe . FILTER(LANG(?formDe) = "de") }` : ''}
    }`);
  if (!rows) return;
  const women = new Set(rows.filter((r) => r.female).map((r) => qid(r.x?.value)));
  const formDe = new Map(rows.filter((r) => r.formDe).map((r) => [qid(r.x?.value), r.formDe!.value]));
  for (const [l, office] of todo) {
    if (!women.has(l.wikidata)) continue;
    const form = office ? formDe.get(qid(office)) : undefined;
    const fem = form ?? (l.officeDe ? feminineDe(l.officeDe) : null);
    if (fem) l.officeDe = fem;
  }
}

// Head nouns of German office titles and their feminine forms (compounds too:
// Bundespräsident, Ministerpräsident, Generalgouverneur).
const FEM_NOUN = /(präsident|minister|kanzler|gouverneur|regierungschef|vorsitzender|premier|staatsrat)(?=\b|s\b)/i;
export function feminineDe(title: string): string | null {
  const words = title.split(' ');
  const i = words.findIndex((w) => FEM_NOUN.test(w) && /^[A-ZÄÖÜ]/.test(w));
  if (i < 0) return null;
  // The noun: "Vorsitzender" → "Vorsitzende", otherwise + "in" (genitive -s dropped).
  words[i] = words[i].replace(FEM_NOUN, (m) => (/vorsitzender$/i.test(m) ? m.slice(0, -1) : `${m}in`)).replace(/ins$/, 'in');
  // An adjective right before it loses its masculine ending: "Französischer" → "Französische".
  if (i > 0 && /^[A-ZÄÖÜ][a-zäöüß]+er$/.test(words[i - 1]) && /isch|lich|ig|al|ar|ier/.test(words[i - 1])) words[i - 1] = words[i - 1].slice(0, -1);
  return words.join(' ');
}

async function fetchGovernment(iso3: string): Promise<Government | null> {
  const iso = WIKIDATA_ISO3[iso3] ?? iso3.replace(/[^A-Z]/g, '');
  const base = await sparql(`
    SELECT ?c ?gov ?govLabel ?hos ?hosLabel ?hosImg ?hosOffice ?hosOfficeLabel ?hosOwn ?hog ?hogLabel ?hogImg ?hogOffice ?hogOfficeLabel ?hogOwn
           ?cap ?capLabel ?capCoord ?leg ?legLabel ?govDe ?hosOfficeDe ?hogOfficeDe ?capDe ?legDe WHERE {
      ?c wdt:P298 "${iso}" .
      OPTIONAL { ?c p:P122 ?govSt . ?govSt ps:P122 ?gov . FILTER NOT EXISTS { ?govSt pq:P582 ?govEnd } ${german('gov')} }
      OPTIONAL { ?c wdt:P35 ?hos . OPTIONAL { ?hos wdt:P18 ?hosImg } }
      OPTIONAL { ?c wdt:P1906 ?hosOffice . BIND(EXISTS { ?hosOffice wdt:P1001|wdt:P17 ?c } AS ?hosOwn) ${german('hosOffice')} }
      OPTIONAL { ?c wdt:P6 ?hog . OPTIONAL { ?hog wdt:P18 ?hogImg } }
      OPTIONAL { ?c wdt:P1313 ?hogOffice . BIND(EXISTS { ?hogOffice wdt:P1001|wdt:P17 ?c } AS ?hogOwn) ${german('hogOffice')} }
      OPTIONAL { ?c wdt:P36 ?cap . OPTIONAL { ?cap wdt:P625 ?capCoord } ${german('cap')} }
      OPTIONAL { ${LEGISLATURE_ITEM[iso3] ?? '?c'} wdt:P194 ?leg ${german('leg')} }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGS}". }
    } LIMIT 60`);
  if (!base || base.length === 0) return null;
  const r0 = base[0];
  const forms = new Map<string, string>();
  for (const r of base) if (r.gov && r.govLabel) forms.set(qid(r.gov.value), r.govLabel.value);
  const systemIds = [...forms.keys()].slice(0, 3);
  const system = systemIds.map((id) => forms.get(id)!);
  const systemDe = systemIds.map((id, i) => base.find((x) => qid(x.gov?.value) === id)?.govDe?.value ?? system[i]);

  // Fallback when the statement-level lookup fails: the country's best-rank value.
  const truthy = (k: 'hos' | 'hog'): Leader | null => {
    const r = base.find((x) => x[k]);
    if (!r) return null;
    const office = r[`${k}OfficeLabel`]?.value ?? (k === 'hos' ? 'Head of state' : 'Head of government');
    return {
      name: r[`${k}Label`]?.value ?? '',
      office,
      ...label('officeDe', r[`${k}OfficeDe`]),
      photo: img(base.find((x) => x[k]?.value === r[k]?.value && x[`${k}Img`])?.[`${k}Img`]?.value),
      wikidata: qid(r[k]?.value),
      role: k,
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
    return { name: c.name, office, ...label('officeDe', offices[k]?.[`${k}OfficeDe`]), photo: c.photo, wikidata: c.id, role: k, ...(c.acting || ACTING_LABEL.test(office) ? { acting: true } : {}) };
  };

  const capRow = base.find((r) => r.capCoord) ?? base.find((r) => r.capLabel);
  const capPoint = parsePoint(capRow?.capCoord?.value);
  const capital = capRow?.capLabel && capPoint ? { name: capRow.capLabel.value, ...label('nameDe', capRow.capDe), ...capPoint } : null;

  let legislature: Government['legislature'] = null;
  let partialGov = !current; // the leader lookup failed: best-rank values, retried soon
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
    legislature = { name, ...(legs.size === 1 ? label('nameDe', base.find((x) => x.legDe)?.legDe) : {}), chambers };
  }

  const headOfState = leader('hos');
  const headOfGovernment = leader('hog');
  await germanForWomen([
    [headOfState, offices.hos?.hosOffice?.value],
    [headOfGovernment, offices.hog?.hogOffice?.value],
  ]);

  const gov: Government = {
    system,
    ...(system.length ? { systemDe } : {}),
    headOfState,
    headOfGovernment,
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
 * dead people never count. Three small queries: joined into one, they time out.
 */
async function fetchLeaders(
  country: string,
  office: { hos: string | null; hog: string | null },
): Promise<Record<'hos' | 'hog', Holder | null> | null> {
  if (!country) return null;
  type Cand = { id: string; start: number; preferred: boolean; acting: boolean };
  const own: Record<'hos' | 'hog', Cand[]> = { hos: [], hog: [] };
  const held: Record<'hos' | 'hog', Cand[]> = { hos: [], hog: [] };
  const cand = (r: SparqlRow): Cand | null =>
    (r.rank?.value ?? '').endsWith('DeprecatedRank') || !/^Q\d+$/.test(qid(r.p?.value))
      ? null
      : {
          id: qid(r.p?.value),
          start: r.start ? Date.parse(r.start.value) || 0 : 0,
          preferred: (r.rank?.value ?? '').endsWith('PreferredRank'),
          acting: r.acting?.value === 'true',
        };
  const OPEN = `?st wikibase:rank ?rank .
        FILTER NOT EXISTS { ?st pq:P582 ?end }
        OPTIONAL { ?st pq:P580 ?start }
        OPTIONAL { ?st pq:P805|pq:P1552|pq:P5102 ?q . FILTER(?q = wd:${ACTING}) BIND(true AS ?acting) }`;
  // The query service, not www.wikidata.org/w/api.php: the latter allows 10
  // requests a minute to clients without a contact address and answered 429.
  // OPEN stands inside each branch; after the UNION the query times out.
  const branch = (item: string, prop: string, k: string) =>
    `{ wd:${item} p:${prop} ?st . ?st ps:${prop} ?p . BIND("${k}" AS ?k) ${OPEN} }`;
  const named = await sparql(`
      SELECT ?k ?p ?start ?rank ?acting WHERE {
        ${[
          branch(country, 'P35', 'own hos'),
          branch(country, 'P6', 'own hog'),
          ...(['hos', 'hog'] as const).filter((k) => office[k]).map((k) => branch(office[k]!, 'P1308', `held ${k}`)),
        ].join(' UNION ')}
      }`);
  if (!named) return null;
  for (const r of named) {
    const [where, k] = (r.k?.value ?? '').split(' ') as ['own' | 'held', 'hos' | 'hog'];
    const c = cand(r);
    if (c) (where === 'own' ? own : held)[k].push(c);
  }
  // People whose own "position held" (P39) is the office, still open: often
  // the only place a new holder appears (Sudan's PM since May 2025). A plain
  // query per office is fast; joined with the rest it times out.
  const offices = (['hos', 'hog'] as const).filter((k) => office[k]);
  if (offices.length) {
    const rows = await sparql(`
      SELECT ?office ?p ?start ?rank ?acting WHERE {
        VALUES ?office { ${offices.map((k) => `wd:${office[k]}`).join(' ')} }
        ?p p:P39 ?st . ?st ps:P39 ?office .
        ${OPEN}
      }`);
    if (!rows) return null;
    for (const r of rows) {
      const k = offices.find((x) => office[x] === qid(r.office?.value));
      const c = cand(r);
      if (k && c) held[k].push(c);
    }
  }
  const ids = [...new Set([...own.hos, ...own.hog, ...held.hos, ...held.hog].map((c) => c.id))].slice(0, 80);
  if (!ids.length) return { hos: null, hog: null };
  const rows = await sparql(`
      SELECT ?p ?pLabel ?img ?dead WHERE {
        VALUES ?p { ${ids.map((id) => `wd:${id}`).join(' ')} }
        OPTIONAL { ?p wdt:P18 ?img }
        BIND(EXISTS { ?p wdt:P570 ?died } AS ?dead)
        SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGS}". }
      }`);
  if (!rows) return null;
  const people = new Map(rows.map((r) => [qid(r.p?.value), r]));
  const alive = (c: Cand) => people.get(c.id)?.dead?.value !== 'true';
  const holder = (c: Cand | undefined): Holder | null => {
    if (!c) return null;
    const e = people.get(c.id);
    return {
      id: c.id,
      name: e?.pLabel?.value ?? c.id,
      photo: img(e?.img?.value),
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
    SELECT ?leg ?ch ?chLabel ?chDe ?seats ?lower WHERE {
      VALUES ?leg { ${values} }
      { ?leg wdt:P527 ?ch . ?ch wdt:P31/wdt:P279* wd:Q10553309 . }
      UNION { VALUES (?leg ?ch) { ${pairs} } }
      OPTIONAL { ?ch wdt:P1342 ?seats }
      OPTIONAL { ?ch wdt:P31 ?lowerT . FILTER(?lowerT = wd:Q375928) BIND(true AS ?lower) }
      ${german('ch')}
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
      byId.set(id, { name: r.chLabel?.value ?? '', ...label('nameDe', r.chDe), seats, parties: [], wikidata: id, lower: !!r.lower, parent });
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
  const chambers: Chamber[] = all.slice(0, 2).map(({ name, nameDe, seats, parties, wikidata }) => ({
    name,
    ...(nameDe ? { nameDe } : {}),
    seats,
    parties,
    wikidata,
  }));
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
    SELECT ?party ?partyLabel ?partyDe ?seats ?color ?when ?end ?rank ?term ?termStart WHERE {
      ?party p:P1410 ?st .
      ?st ps:P1410 ?seats ; ?q wd:${chamberId} ; wikibase:rank ?rank .
      FILTER(?rank != wikibase:DeprecatedRank)
      OPTIONAL { ?st pq:P585 ?t1 } OPTIONAL { ?st pq:P580 ?t2 }
      BIND(COALESCE(?t1, ?t2) AS ?when)
      OPTIONAL { ?st pq:P582 ?end }
      OPTIONAL { ?st pq:P2937 ?term . OPTIONAL { ?term wdt:P580 ?termStart } }
      ?party wdt:P31/wdt:P279* wd:Q7278 .
      OPTIONAL { ?party wdt:P465 ?color }
      ${german('party')}
      SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGS}". }
    }`);
  if (!rows) return null;
  interface Stmt {
    party: string;
    name: string;
    nameDe?: string;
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
      ...label('nameDe', r.partyDe),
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
  return parties.map(({ name, nameDe, seats, color }) => ({ name, ...(nameDe ? { nameDe } : {}), seats, color }));
}

const GOV_TTL = 12 * 3600 * 1000;
const GOV_KEEP = 45 * 86400 * 1000;
const govKey = (iso3: string) => `gov:v3:${iso3}`;

/**
 * Government profile. Complete results are also kept in the database: a restart
 * doesn't ask Wikidata for all 198 countries again, and a failed or timed-out
 * query shows the last good profile instead of a blank panel.
 */
export async function getGovernment(iso3: string, background = false) {
  const key = `gov:${iso3}`;
  const g = await cached(key, GOV_TTL, async () => {
    const saved = await kvGet<Government>(govKey(iso3));
    const age = saved ? Date.now() - saved.updatedAt : Infinity;
    if (saved && age < GOV_TTL) return saved.value;
    const refresh = async () => {
      const fresh = await fetchGovernment(iso3);
      if (fresh && !PARTIAL.has(fresh)) await kvSet(govKey(iso3), fresh);
      return fresh;
    };
    // A visitor gets the saved profile at once and it is refreshed behind them.
    if (saved && age < GOV_KEEP && !background) {
      void refresh().catch(() => undefined);
      const old = { ...saved.value };
      PARTIAL.add(old); // read the refreshed one soon
      return old;
    }
    const fresh = await refresh();
    if (fresh && !PARTIAL.has(fresh)) return fresh;
    if (saved && age < GOV_KEEP) {
      const old = { ...saved.value };
      PARTIAL.add(old); // try again soon
      return old;
    }
    return fresh;
  });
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
const WB = {
  population: 'SP.POP.TOTL',
  gdp: 'NY.GDP.MKTP.CD',
  gdpGrowth: 'NY.GDP.MKTP.KD.ZG',
  gdpPerCapita: 'NY.GDP.PCAP.CD',
  inflation: 'FP.CPI.TOTL.ZG',
  unemployment: 'SL.UEM.TOTL.ZS',
  debt: 'GC.DOD.TOTL.GD.ZS',
  military: 'MS.MIL.XPND.GD.ZS',
} as const;
export type IndicatorKey = 'population' | 'gdp' | 'gdpGrowth' | 'gdpPerCapita' | 'inflation' | 'unemployment' | 'debt' | 'military';
export type Indicators = Partial<Record<IndicatorKey, { value: number; year: string; /** When not the World Bank. */ src?: string }>> & {
  /** Figures whose request failed just now: "not available right now", not "no data". */
  failed?: IndicatorKey[];
};

const OLDEST = () => new Date().getUTCFullYear() - 8; // older figures are left out

export function getIndicators(iso3: string) {
  return cached(`wb:${iso3}`, 24 * 3600 * 1000, async (): Promise<Indicators> => {
    const out: Indicators = {};
    const wbCode = iso3 === 'UNK' ? 'XKX' : iso3; // Kosovo: the World Bank uses XKX
    const failed: IndicatorKey[] = [];
    await Promise.all(
      (Object.entries(WB) as [IndicatorKey, string][]).map(async ([k, code]) => {
        const url = `https://api.worldbank.org/v2/country/${wbCode}/indicator/${code}?format=json&mrnev=1`;
        type Reply = [unknown, { value: number | null; date: string }[] | null];
        const j = (await getJson<Reply>(url, {}, 8000)) ?? (await getJson<Reply>(url, {}, 8000));
        if (j == null) failed.push(k);
        const row = Array.isArray(j) ? j[1]?.[0] : undefined;
        // Skip figures too old to be meaningful (some series stop decades ago).
        if (row && Number(row.date) >= OLDEST() && typeof row.value === 'number')
          out[k] = { value: row.value, year: row.date };
      }),
    );
    // Gaps the World Bank leaves: EU/EFTA government debt from Eurostat (general
    // government, the EU's official measure), population and GDP from Wikidata
    // (Taiwan and the Vatican are not in the World Bank's list).
    const fill = await Promise.all([
      !out.debt ? eurostatDebt(iso3) : null,
      !out.population || !out.gdp ? wikidataFigures(iso3) : null,
    ]);
    if (fill[0]) out.debt = fill[0];
    if (fill[1]?.population && !out.population) out.population = fill[1].population;
    if (fill[1]?.gdp && !out.gdp) out.gdp = fill[1].gdp;
    for (const k of ['debt', 'population', 'gdp'] as const) {
      const i = failed.indexOf(k);
      if (out[k] && i >= 0) failed.splice(i, 1);
    }
    if (failed.length) {
      out.failed = failed;
      partial.add(out);
    }
    return out;
  });
}

// Eurostat uses ISO 3166 alpha-2 codes, except EL for Greece.
const EUROSTAT_GEO: Record<string, string> = {
  AUT: 'AT', BEL: 'BE', BGR: 'BG', HRV: 'HR', CYP: 'CY', CZE: 'CZ', DNK: 'DK', EST: 'EE', FIN: 'FI', FRA: 'FR', DEU: 'DE',
  GRC: 'EL', HUN: 'HU', IRL: 'IE', ITA: 'IT', LVA: 'LV', LTU: 'LT', LUX: 'LU', MLT: 'MT', NLD: 'NL', POL: 'PL', PRT: 'PT',
  ROU: 'RO', SVK: 'SK', SVN: 'SI', ESP: 'ES', SWE: 'SE', NOR: 'NO', ISL: 'IS', CHE: 'CH',
};
async function eurostatDebt(iso3: string): Promise<{ value: number; year: string; src: string } | null> {
  const geo = EUROSTAT_GEO[iso3];
  if (!geo) return null;
  const j = await getJson<{ value?: Record<string, number>; dimension?: { time?: { category?: { index?: Record<string, number> } } } }>(
    `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10dd_edpt1?format=JSON&unit=PC_GDP&sector=S13&na_item=GD&geo=${geo}&lastTimePeriod=1`,
    {},
    10000,
  );
  const year = Object.keys(j?.dimension?.time?.category?.index ?? {})[0];
  const value = j?.value?.['0'];
  return year && typeof value === 'number' && Number(year) >= OLDEST() ? { value, year, src: 'Eurostat' } : null;
}

/** Latest population (P1082) and nominal GDP in US dollars (P2131) on Wikidata, with their dates. */
async function wikidataFigures(iso3: string): Promise<Partial<Record<'population' | 'gdp', { value: number; year: string; src: string }>> | null> {
  const iso = WIKIDATA_ISO3[iso3] ?? iso3.replace(/[^A-Z]/g, '');
  const rows = await sparql(`
    SELECT ?k ?v ?t WHERE {
      ?c wdt:P298 "${iso}" .
      { ?c p:P1082 ?s . ?s ps:P1082 ?v ; pq:P585 ?t ; wikibase:rank ?r . BIND("population" AS ?k) }
      UNION
      { ?c p:P2131 ?s . ?s psv:P2131 ?n ; pq:P585 ?t ; wikibase:rank ?r . ?n wikibase:quantityAmount ?v ; wikibase:quantityUnit wd:Q4917 . BIND("gdp" AS ?k) }
      FILTER(?r != wikibase:DeprecatedRank)
    }`);
  if (!rows) return null;
  const out: Partial<Record<'population' | 'gdp', { value: number; year: string; src: string }>> = {};
  for (const k of ['population', 'gdp'] as const) {
    const best = rows
      .filter((r) => r.k?.value === k && r.v && r.t)
      .map((r) => ({ value: Number(r.v!.value), year: r.t!.value.slice(0, 4) }))
      .filter((r) => Number.isFinite(r.value) && r.value > 0 && Number(r.year) >= OLDEST())
      .sort((a, b) => Number(b.year) - Number(a.year))[0];
    if (best) out[k] = { ...best, src: 'Wikidata' };
  }
  return out;
}
