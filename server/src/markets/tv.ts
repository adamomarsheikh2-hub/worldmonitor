// Map a Yahoo Finance symbol (+ the exchange code Yahoo reports) to the
// TradingView "EXCHANGE:TICKER" symbol used by the embedded chart widget.

const BY_SUFFIX: Record<string, string> = {
  DE: 'XETR', L: 'LSE', PA: 'EURONEXT', AS: 'EURONEXT', BR: 'EURONEXT', LS: 'EURONEXT', IR: 'EURONEXT',
  MI: 'MIL', MC: 'BME', SW: 'SIX', T: 'TSE', HK: 'HKEX', SS: 'SSE', SZ: 'SZSE', NS: 'NSE', BO: 'BSE',
  KS: 'KRX', KQ: 'KRX', TW: 'TWSE', TWO: 'TPEX', AX: 'ASX', TO: 'TSX', V: 'TSXV', SA: 'BMFBOVESPA',
  MX: 'BMV', SR: 'TADAWUL', IS: 'BIST', TA: 'TASE', JO: 'JSE', ST: 'OMXSTO', CO: 'OMXCOP', HE: 'OMXHEX',
  OL: 'OSL', SI: 'SGX', VI: 'VIE', WA: 'GPW', AT: 'ATHEX', JK: 'IDX', KL: 'MYX', BK: 'SET', NZ: 'NZX',
  CA: 'EGX', AE: 'DFM',
};

const US_EXCHANGES: Record<string, string> = {
  NMS: 'NASDAQ', NGM: 'NASDAQ', NCM: 'NASDAQ', NAS: 'NASDAQ',
  NYQ: 'NYSE', NYS: 'NYSE', ASE: 'AMEX', PCX: 'AMEX', BTS: 'CBOE',
};

export function toTradingView(yahooSymbol: string, exchangeCode = ''): string | null {
  if (yahooSymbol.startsWith('^') || yahooSymbol.includes('=')) return null; // indices / FX / futures: not mapped
  const dot = yahooSymbol.lastIndexOf('.');
  if (dot < 0) {
    if (yahooSymbol.endsWith('-USD')) return `CRYPTO:${yahooSymbol.replace('-USD', 'USD')}`;
    const ex = US_EXCHANGES[exchangeCode] ?? 'NASDAQ';
    return `${ex}:${yahooSymbol.replace('-', '.')}`;
  }
  let base = yahooSymbol.slice(0, dot);
  const suffix = yahooSymbol.slice(dot + 1).toUpperCase();
  const ex = BY_SUFFIX[suffix];
  if (!ex) return null;
  if (suffix === 'HK') base = String(Number(base)); // 0700 → 700
  // Share classes: Yahoo "NOVO-B" → TradingView "NOVO_B"; "VOW3" stays.
  if (['ST', 'CO', 'HE', 'OL'].includes(suffix)) base = base.replace('-', '_');
  return `${ex}:${base}`;
}

// Where TradingView's ticker differs from Yahoo's base symbol.
// Checked against TradingView's symbol search (Dec 2026).
const OVERRIDES: Record<string, string> = {
  'RO.SW': 'SIX:RO',
  'BP.L': 'LSE:BP.',
  'BA.L': 'LSE:BA.',
  'AMXB.MX': 'BMV:AMX/B',
  'GFNORTEO.MX': 'BMV:GFNORTE/O',
  'FEMSAUBD.MX': 'BMV:FEMSA/UBD',
  'GMEXICOB.MX': 'BMV:GMEXICO/B',
  'CEMEXCPO.MX': 'BMV:CEMEX/CPO',
};

export function tvSymbol(yahooSymbol: string, exchangeCode = ''): string | null {
  return OVERRIDES[yahooSymbol] ?? toTradingView(yahooSymbol, exchangeCode);
}
