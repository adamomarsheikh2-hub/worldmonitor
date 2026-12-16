// Exchanges the market search knows: Yahoo symbol suffix ↔ TradingView prefix,
// display name, country, and whether TradingView's free widget may show it.
// Widget coverage was tested in the widget itself on 2026-12-16 and compared with
// TradingView's "Available markets" pages (docs/providers/tradingview.md).

export interface Exchange {
  /** Yahoo suffix ('' = US symbols without one). */
  suffix: string;
  tv: string;
  name: string;
  iso3: string;
  /** The free TradingView widget shows this exchange's symbols. */
  widget: boolean;
  /** A secondary venue for shares whose home listing is elsewhere (ranked last). */
  secondary?: boolean;
}

const E = (suffix: string, tv: string, name: string, iso3: string, widget: boolean, secondary = false): Exchange => ({
  suffix, tv, name, iso3, widget, ...(secondary ? { secondary } : {}),
});

export const EXCHANGES: Exchange[] = [
  E('DE', 'XETR', 'Xetra', 'DEU', true),
  E('F', 'FWB', 'Frankfurt', 'DEU', true, true),
  E('SG', 'SWB', 'Stuttgart', 'DEU', true, true),
  E('HM', 'HAM', 'Hamburg', 'DEU', true, true),
  E('MU', 'MUN', 'Munich', 'DEU', true, true),
  E('BE', 'BER', 'Berlin', 'DEU', false, true),
  E('DU', 'DUS', 'Düsseldorf', 'DEU', true, true),
  E('HA', 'HAN', 'Hanover', 'DEU', true, true),
  E('L', 'LSE', 'London', 'GBR', false),
  E('PA', 'EURONEXT', 'Euronext Paris', 'FRA', true),
  E('AS', 'EURONEXT', 'Euronext Amsterdam', 'NLD', true),
  E('BR', 'EURONEXT', 'Euronext Brussels', 'BEL', true),
  E('LS', 'EURONEXT', 'Euronext Lisbon', 'PRT', true),
  E('IR', 'EURONEXT', 'Euronext Dublin', 'IRL', true),
  E('MI', 'MIL', 'Milan', 'ITA', true),
  E('MC', 'BME', 'Madrid', 'ESP', true),
  E('SW', 'SIX', 'SIX Swiss', 'CHE', true),
  E('ST', 'OMXSTO', 'Stockholm', 'SWE', true),
  E('CO', 'OMXCOP', 'Copenhagen', 'DNK', true),
  E('HE', 'OMXHEX', 'Helsinki', 'FIN', true),
  E('OL', 'OSL', 'Oslo', 'NOR', true),
  E('VI', 'VIE', 'Vienna', 'AUT', true),
  E('WA', 'GPW', 'Warsaw', 'POL', true),
  E('AT', 'ATHEX', 'Athens', 'GRC', true),
  E('PR', 'PSECZ', 'Prague', 'CZE', true),
  E('BD', 'BET', 'Budapest', 'HUN', true),
  E('RO', 'BVB', 'Bucharest', 'ROU', true),
  E('IS', 'BIST', 'Istanbul', 'TUR', false),
  E('TA', 'TASE', 'Tel Aviv', 'ISR', true),
  E('T', 'TSE', 'Tokyo', 'JPN', false),
  E('HK', 'HKEX', 'Hong Kong', 'HKG', false),
  E('SS', 'SSE', 'Shanghai', 'CHN', true),
  E('SZ', 'SZSE', 'Shenzhen', 'CHN', true),
  E('NS', 'NSE', 'NSE India', 'IND', false),
  E('BO', 'BSE', 'BSE India', 'IND', true),
  E('KS', 'KRX', 'Korea', 'KOR', false),
  E('KQ', 'KRX', 'Kosdaq', 'KOR', false),
  E('TW', 'TWSE', 'Taiwan', 'TWN', false),
  E('TWO', 'TPEX', 'Taipei', 'TWN', true),
  E('AX', 'ASX', 'ASX Australia', 'AUS', true),
  E('NZ', 'NZX', 'New Zealand', 'NZL', false),
  E('SI', 'SGX', 'Singapore', 'SGP', false),
  E('JK', 'IDX', 'Jakarta', 'IDN', true),
  E('KL', 'MYX', 'Kuala Lumpur', 'MYS', false),
  E('BK', 'SET', 'Bangkok', 'THA', false),
  E('TO', 'TSX', 'Toronto', 'CAN', true),
  E('V', 'TSXV', 'TSX Venture', 'CAN', true),
  E('SA', 'BMFBOVESPA', 'B3 São Paulo', 'BRA', true),
  E('MX', 'BMV', 'Mexico', 'MEX', false),
  E('BA', 'BCBA', 'Buenos Aires', 'ARG', true),
  E('SR', 'TADAWUL', 'Saudi Exchange', 'SAU', false),
  E('AE', 'DFM', 'Dubai', 'ARE', false),
  E('QA', 'QSE', 'Qatar', 'QAT', false),
  E('KW', 'KSE', 'Kuwait', 'KWT', true),
  E('CA', 'EGX', 'Egypt', 'EGY', true),
  E('JO', 'JSE', 'Johannesburg', 'ZAF', false),
  // Abu Dhabi: Yahoo does not carry it and the widget answers "not available here".
  E('', 'ADX', 'Abu Dhabi', 'ARE', false),
];

export const BY_SUFFIX: Record<string, Exchange> = Object.fromEntries(
  EXCHANGES.filter((e) => e.suffix).map((e) => [e.suffix, e]),
);

/** US venues by the exchange code Yahoo reports. */
const US = (tv: string, name: string, secondary = false) => E('', tv, name, 'USA', true, secondary);
export const US_BY_CODE: Record<string, Exchange> = {
  NMS: US('NASDAQ', 'NASDAQ'), NGM: US('NASDAQ', 'NASDAQ'), NCM: US('NASDAQ', 'NASDAQ'), NAS: US('NASDAQ', 'NASDAQ'),
  NYQ: US('NYSE', 'NYSE'), NYS: US('NYSE', 'NYSE'), ASE: US('AMEX', 'NYSE American'), PCX: US('AMEX', 'NYSE Arca'),
  BTS: US('CBOE', 'Cboe'),
  PNK: US('OTC', 'US OTC', true), OQX: US('OTC', 'US OTC', true), OQB: US('OTC', 'US OTC', true), OEM: US('OTC', 'US OTC', true),
};
const US_PREFIXES = new Set(['NASDAQ', 'NYSE', 'AMEX', 'CBOE', 'OTC', 'ARCA']);
/** Other names people type for a TradingView prefix. */
const PREFIX_ALIASES: Record<string, string> = {
  XETRA: 'XETR', ETR: 'XETR', FRA: 'FWB', LON: 'LSE', EPA: 'EURONEXT', TYO: 'TSE', HKG: 'HKEX', SWX: 'SIX', B3: 'BMFBOVESPA', KUWAIT: 'KSE',
};

export const TV_SYMBOL_RE = /^([A-Z0-9_]{2,12}):([A-Z0-9][A-Z0-9._&/!-]{0,23})$/;

/** "xetr:rhm" → { prefix: 'XETR', ticker: 'RHM' }, or null when it isn't EXCHANGE:SYMBOL. */
export function parseTv(input: string): { prefix: string; ticker: string } | null {
  const m = input.trim().toUpperCase().match(TV_SYMBOL_RE);
  return m ? { prefix: PREFIX_ALIASES[m[1]] ?? m[1], ticker: m[2] } : null;
}

export const exchangeByTv = (prefix: string): Exchange | undefined =>
  EXCHANGES.find((e) => e.tv === prefix) ?? Object.values(US_BY_CODE).find((e) => e.tv === prefix);

/** Yahoo symbols a TradingView symbol can stand for (Euronext covers five cities). */
export function yahooCandidates(prefix: string, ticker: string): string[] {
  if (US_PREFIXES.has(prefix)) return [ticker.replace(/[./]/g, '-')];
  return EXCHANGES.filter((e) => e.tv === prefix && e.suffix).map((e) => {
    let base = ticker.replace(/[_/]/g, '-').replace(/\.$/, '');
    if (e.suffix === 'HK' && /^\d+$/.test(base)) base = base.padStart(4, '0');
    return `${base}.${e.suffix}`;
  });
}

/** The exchange of a Yahoo symbol, or null for indices, FX, futures and crypto. */
export function exchangeOf(yahooSymbol: string, exchangeCode = ''): Exchange | null {
  if (yahooSymbol.startsWith('^') || yahooSymbol.includes('=')) return null;
  const dot = yahooSymbol.lastIndexOf('.');
  if (dot >= 0) return BY_SUFFIX[yahooSymbol.slice(dot + 1).toUpperCase()] ?? null;
  if (yahooSymbol.endsWith('-USD')) return null;
  return US_BY_CODE[exchangeCode] ?? null;
}
