// Market registry: what the Markets mode tracks. Symbols are Yahoo Finance
// symbols (quotes come from Yahoo's public chart endpoint); TradingView
// symbols for the stock charts are derived from them in ./tv.ts.

export interface Instrument {
  symbol: string;
  name: string;
}

export interface SnapshotGroup {
  key: string;
  label: string;
  items: Instrument[];
}

export const SNAPSHOT: SnapshotGroup[] = [
  {
    key: 'indices',
    label: 'Indices',
    items: [
      { symbol: '^GSPC', name: 'S&P 500' },
      { symbol: '^IXIC', name: 'Nasdaq' },
      { symbol: '^DJI', name: 'Dow Jones' },
      { symbol: '^STOXX50E', name: 'Euro Stoxx 50' },
      { symbol: '^FTSE', name: 'FTSE 100' },
      { symbol: '^GDAXI', name: 'DAX' },
      { symbol: '^N225', name: 'Nikkei 225' },
      { symbol: '^HSI', name: 'Hang Seng' },
      { symbol: '000001.SS', name: 'Shanghai Comp.' },
      { symbol: '^NSEI', name: 'Nifty 50' },
    ],
  },
  {
    key: 'fx',
    label: 'Currencies',
    items: [
      { symbol: 'DX-Y.NYB', name: 'US Dollar Index' },
      { symbol: 'EURUSD=X', name: 'EUR/USD' },
      { symbol: 'GBPUSD=X', name: 'GBP/USD' },
      { symbol: 'USDJPY=X', name: 'USD/JPY' },
      { symbol: 'USDCNY=X', name: 'USD/CNY' },
      { symbol: 'USDINR=X', name: 'USD/INR' },
    ],
  },
  {
    key: 'commodities',
    label: 'Commodities',
    items: [
      { symbol: 'BZ=F', name: 'Brent crude' },
      { symbol: 'CL=F', name: 'WTI crude' },
      { symbol: 'NG=F', name: 'Natural gas' },
      { symbol: 'GC=F', name: 'Gold' },
      { symbol: 'SI=F', name: 'Silver' },
      { symbol: 'HG=F', name: 'Copper' },
      { symbol: 'ZW=F', name: 'Wheat' },
    ],
  },
  {
    key: 'crypto',
    label: 'Crypto & risk',
    items: [
      { symbol: 'BTC-USD', name: 'Bitcoin' },
      { symbol: 'ETH-USD', name: 'Ethereum' },
      { symbol: '^VIX', name: 'VIX (volatility)' },
      { symbol: '^TNX', name: 'US 10Y yield' },
    ],
  },
];

/** Each country's benchmark stock index. */
export const COUNTRY_INDEX: Record<string, Instrument> = {
  USA: { symbol: '^GSPC', name: 'S&P 500' },
  CAN: { symbol: '^GSPTSE', name: 'S&P/TSX Composite' },
  MEX: { symbol: '^MXX', name: 'S&P/BMV IPC' },
  BRA: { symbol: '^BVSP', name: 'Ibovespa' },
  ARG: { symbol: '^MERV', name: 'MERVAL' },
  GBR: { symbol: '^FTSE', name: 'FTSE 100' },
  DEU: { symbol: '^GDAXI', name: 'DAX' },
  FRA: { symbol: '^FCHI', name: 'CAC 40' },
  ITA: { symbol: 'FTSEMIB.MI', name: 'FTSE MIB' },
  ESP: { symbol: '^IBEX', name: 'IBEX 35' },
  NLD: { symbol: '^AEX', name: 'AEX' },
  CHE: { symbol: '^SSMI', name: 'SMI' },
  SWE: { symbol: '^OMX', name: 'OMX Stockholm 30' },
  DNK: { symbol: '^OMXC25', name: 'OMX Copenhagen 25' },
  FIN: { symbol: '^OMXH25', name: 'OMX Helsinki 25' },
  POL: { symbol: 'WIG20.WA', name: 'WIG20' },
  HUN: { symbol: '^BUX.BD', name: 'BUX' },
  AUT: { symbol: '^ATX', name: 'ATX' },
  BEL: { symbol: '^BFX', name: 'BEL 20' },
  PRT: { symbol: 'PSI20.LS', name: 'PSI' },
  IRL: { symbol: '^ISEQ', name: 'ISEQ All Share' },
  GRC: { symbol: 'GD.AT', name: 'Athens General' },
  TUR: { symbol: 'XU100.IS', name: 'BIST 100' },
  ISR: { symbol: 'TA35.TA', name: 'TA-35' },
  SAU: { symbol: '^TASI.SR', name: 'Tadawul All Share' },
  EGY: { symbol: '^CASE30', name: 'EGX 30' },
  ZAF: { symbol: '^J203.JO', name: 'JSE All Share' },
  IND: { symbol: '^NSEI', name: 'Nifty 50' },
  CHN: { symbol: '000001.SS', name: 'SSE Composite' },
  HKG: { symbol: '^HSI', name: 'Hang Seng' },
  JPN: { symbol: '^N225', name: 'Nikkei 225' },
  KOR: { symbol: '^KS11', name: 'KOSPI' },
  TWN: { symbol: '^TWII', name: 'TAIEX' },
  SGP: { symbol: '^STI', name: 'Straits Times' },
  AUS: { symbol: '^AXJO', name: 'S&P/ASX 200' },
  NZL: { symbol: '^NZ50', name: 'NZX 50' },
  IDN: { symbol: '^JKSE', name: 'IDX Composite' },
  MYS: { symbol: '^KLSE', name: 'FTSE Bursa KLCI' },
  THA: { symbol: '^SET.BK', name: 'SET' },
  PHL: { symbol: 'PSEI.PS', name: 'PSEi' },
  VNM: { symbol: '^VNINDEX.VN', name: 'VN-Index' },
};

/**
 * Largest listed companies per country (by market value, approximate order).
 * Curated list of real tickers; quotes are fetched live.
 */
export const COMPANIES: Record<string, string[]> = {
  USA: ['NVDA', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'AVGO', 'BRK-B', 'TSLA', 'JPM', 'LLY', 'V'],
  CHN: ['0700.HK', '600519.SS', '1398.HK', '9988.HK', '0939.HK', '1211.HK', '3690.HK', '0857.HK'],
  JPN: ['7203.T', '8306.T', '6758.T', '9984.T', '8035.T', '6861.T', '9983.T', '7974.T'],
  DEU: ['SAP.DE', 'SIE.DE', 'ALV.DE', 'DTE.DE', 'RHM.DE', 'MUV2.DE', 'MBG.DE', 'BMW.DE', 'BAS.DE', 'VOW3.DE'],
  GBR: ['AZN.L', 'SHEL.L', 'HSBA.L', 'ULVR.L', 'RIO.L', 'BP.L', 'BA.L', 'GSK.L', 'REL.L', 'LSEG.L'],
  FRA: ['MC.PA', 'RMS.PA', 'OR.PA', 'TTE.PA', 'AIR.PA', 'SAN.PA', 'SU.PA', 'BNP.PA'],
  IND: ['RELIANCE.NS', 'HDFCBANK.NS', 'TCS.NS', 'BHARTIARTL.NS', 'ICICIBANK.NS', 'INFY.NS', 'SBIN.NS', 'ITC.NS'],
  KOR: ['005930.KS', '000660.KS', '373220.KS', '207940.KS', '005380.KS', '035420.KS'],
  TWN: ['2330.TW', '2317.TW', '2454.TW', '2308.TW', '2412.TW'],
  CAN: ['RY.TO', 'SHOP.TO', 'TD.TO', 'ENB.TO', 'BN.TO', 'CNQ.TO', 'CNR.TO', 'BMO.TO'],
  AUS: ['CBA.AX', 'BHP.AX', 'CSL.AX', 'NAB.AX', 'WBC.AX', 'ANZ.AX', 'WES.AX', 'MQG.AX'],
  BRA: ['PETR4.SA', 'ITUB4.SA', 'VALE3.SA', 'BBDC4.SA', 'ABEV3.SA', 'BBAS3.SA', 'WEGE3.SA'],
  CHE: ['NESN.SW', 'RO.SW', 'NOVN.SW', 'UBSG.SW', 'ABBN.SW', 'ZURN.SW', 'CFR.SW'],
  NLD: ['ASML.AS', 'PRX.AS', 'INGA.AS', 'ADYEN.AS', 'HEIA.AS', 'AD.AS', 'PHIA.AS'],
  SAU: ['2222.SR', '1120.SR', '1180.SR', '7010.SR', '2010.SR', '2082.SR'],
  ITA: ['UCG.MI', 'ISP.MI', 'RACE.MI', 'ENEL.MI', 'ENI.MI', 'G.MI', 'STLAM.MI'],
  ESP: ['ITX.MC', 'SAN.MC', 'IBE.MC', 'BBVA.MC', 'TEF.MC', 'AMS.MC'],
  SWE: ['ATCO-A.ST', 'INVE-B.ST', 'VOLV-B.ST', 'ERIC-B.ST', 'SEB-A.ST', 'HM-B.ST'],
  DNK: ['NOVO-B.CO', 'DSV.CO', 'MAERSK-B.CO', 'VWS.CO', 'ORSTED.CO'],
  NOR: ['EQNR.OL', 'DNB.OL', 'TEL.OL', 'NHY.OL', 'AKRBP.OL'],
  MEX: ['WALMEX.MX', 'AMXB.MX', 'GFNORTEO.MX', 'FEMSAUBD.MX', 'GMEXICOB.MX', 'CEMEXCPO.MX'],
  ZAF: ['NPN.JO', 'FSR.JO', 'SBK.JO', 'MTN.JO', 'AGL.JO', 'SOL.JO'],
  TUR: ['ASELS.IS', 'THYAO.IS', 'KCHOL.IS', 'BIMAS.IS', 'GARAN.IS', 'AKBNK.IS'],
  ISR: ['TEVA.TA', 'LUMI.TA', 'POLI.TA', 'ESLT.TA', 'NICE.TA', 'ICL.TA'],
  SGP: ['D05.SI', 'O39.SI', 'U11.SI', 'Z74.SI', 'C6L.SI'],
  HKG: ['0005.HK', '1299.HK', '0388.HK', '0016.HK', '0001.HK', '0002.HK'],
  IDN: ['BBCA.JK', 'BBRI.JK', 'BMRI.JK', 'TLKM.JK', 'ASII.JK'],
  POL: ['PKO.WA', 'PKN.WA', 'PZU.WA', 'PEO.WA', 'CDR.WA'],
  BEL: ['ABI.BR', 'KBC.BR', 'UCB.BR', 'ARGX.BR'],
  IRL: ['RYA.IR', 'KRZ.IR', 'A5G.IR', 'BIRG.IR'],
  AUT: ['EBS.VI', 'OMV.VI', 'VER.VI', 'RBI.VI'],
  ARG: ['MELI', 'YPF', 'GGAL', 'PAM'],
  ARE: ['EMAAR.AE', 'DIB.AE'],
};
