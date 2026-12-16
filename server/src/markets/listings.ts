// Curated listings for the market search: index members and large companies on the
// major exchanges. Yahoo symbol | company name. Every row was checked against Yahoo's
// chart endpoint on 2026-12-16 (it returned a current price and this name).
// The search also asks Yahoo for anything not in this list (see ./search.ts).
export const LISTINGS = `
ADS.DE|adidas AG
AIR.DE|Airbus SE
ALV.DE|Allianz SE
BAS.DE|BASF SE
BAYN.DE|Bayer Aktiengesellschaft
BEI.DE|Beiersdorf Aktiengesellschaft
BMW.DE|Bayerische Motoren Werke Aktiengesellschaft
BNR.DE|Brenntag SE
CBK.DE|Commerzbank AG
CON.DE|Continental Aktiengesellschaft
DTG.DE|Daimler Truck Holding AG
DBK.DE|Deutsche Bank Aktiengesellschaft
DB1.DE|Deutsche Börse AG
DHL.DE|DHL AG
DTE.DE|Deutsche Telekom AG
EOAN.DE|E.ON SE
FRE.DE|Fresenius SE & Co. KGaA
FME.DE|Fresenius Medical Care AG
G1A.DE|GEA Group Aktiengesellschaft
HNR1.DE|Hannover Rück SE
HEI.DE|Heidelberg Materials AG
HEN3.DE|Henkel AG & Co. KGaA
IFX.DE|Infineon Technologies AG
MBG.DE|Mercedes-Benz Group AG
MRK.DE|Merck KGaA
MTX.DE|MTU Aero Engines AG
MUV2.DE|Münchener Rückversicherungs-Gesellschaft Aktiengesellschaft in München
QIA.DE|Qiagen N.V.
RHM.DE|Rheinmetall AG
RWE.DE|RWE Aktiengesellschaft
SAP.DE|SAP SE
G24.DE|Scout24 SE
SIE.DE|Siemens Aktiengesellschaft
ENR.DE|Siemens Energy AG
SHL.DE|Siemens Healthineers AG
SY1.DE|Symrise AG
VOW3.DE|Volkswagen AG
VNA.DE|Vonovia SE
ZAL.DE|Zalando SE
P911.DE|Dr. Ing. h.c. F. Porsche AG
PAH3.DE|Porsche Automobil Holding SE
SRT3.DE|Sartorius Aktiengesellschaft
8TRA.DE|Traton SE
HOT.DE|HOCHTIEF Aktiengesellschaft
LHA.DE|Deutsche Lufthansa AG
EVK.DE|Evonik Industries AG
FRA.DE|Fraport AG
KGX.DE|KION GROUP AG
KBX.DE|Knorr-Bremse AG
HAG.DE|Hensoldt AG
R3NK.DE|RENK Group AG
TKA.DE|thyssenkrupp AG
TKMS.DE|TKMS AG & Co KGaA
BC8.DE|Bechtle AG
BOSS.DE|Hugo Boss AG
PUM.DE|PUMA SE
NEM.DE|Nemetschek SE
NDX1.DE|Nordex SE
LEG.DE|LEG Immobilien SE
TLX.DE|Talanx AG
FNTN.DE|freenet AG
HFG.DE|HelloFresh SE
DHER.DE|Delivery Hero SE
WCH.DE|Wacker Chemie AG
SZG.DE|Salzgitter AG
NDA.DE|Aurubis AG
KRN.DE|Krones AG
GBF.DE|Bilfinger SE
EVD.DE|CTS Eventim AG & Co. KGaA
AIXA.DE|AIXTRON SE
DEZ.DE|DEUTZ Aktiengesellschaft
LXS.DE|LANXESS Aktiengesellschaft
SDF.DE|K+S Aktiengesellschaft
UTDI.DE|United Internet AG
RAA.DE|RATIONAL Aktiengesellschaft
JEN.DE|Jenoptik AG
HLAG.DE|Hapag-Lloyd Aktiengesellschaft
DWS.DE|DWS Group GmbH & Co. KGaA
TUI1.DE|TUI AG
AZN.L|AstraZeneca PLC
SHEL.L|Shell plc
HSBA.L|HSBC Holdings plc
ULVR.L|Unilever PLC
RIO.L|Rio Tinto Group
BP.L|BP p.l.c.
BA.L|BAE Systems plc
GSK.L|GSK plc
REL.L|RELX PLC
LSEG.L|London Stock Exchange Group plc
RR.L|Rolls-Royce Holdings plc
BARC.L|Barclays PLC
LLOY.L|Lloyds Banking Group plc
NWG.L|NatWest Group plc
STAN.L|Standard Chartered PLC
VOD.L|Vodafone Group Public Limited Company
BT-A.L|BT Group plc
TSCO.L|Tesco PLC
DGE.L|Diageo plc
BATS.L|British American Tobacco p.l.c.
IMB.L|Imperial Brands PLC
GLEN.L|Glencore plc
AAL.L|Anglo American plc
ANTO.L|Antofagasta plc
PRU.L|Prudential plc
AV.L|Aviva plc
LGEN.L|Legal & General Group Plc
NG.L|National Grid plc
SSE.L|SSE plc
CNA.L|Centrica plc
CPG.L|Compass Group PLC
EXPN.L|Experian plc
III.L|3i Group Ord
NXT.L|NEXT plc
SBRY.L|J Sainsbury plc
JD.L|JD Sports Fashion Plc
IAG.L|International Consolidated Airlines Group S.A.
EZJ.L|easyJet plc
BAB.L|Babcock International Group PLC
QQ.L|QinetiQ Group plc
HLMA.L|Halma plc
WPP.L|WPP plc
MC.PA|LVMH Moët Hennessy - Louis Vuitton, Société Européenne
RMS.PA|Hermès International Société en commandite par actions
OR.PA|L'Oréal S.A.
TTE.PA|TotalEnergies SE
AIR.PA|Airbus SE
SAN.PA|Sanofi
SU.PA|Schneider Electric S.E.
BNP.PA|BNP Paribas SA
AI.PA|L'Air Liquide S.A.
EL.PA|EssilorLuxottica Société anonyme
SAF.PA|Safran SA
HO.PA|Thales S.A.
CS.PA|AXA SA
DG.PA|Vinci SA
KER.PA|Kering SA
CAP.PA|Capgemini SE
GLE.PA|Société Générale Société anonyme
ACA.PA|Crédit Agricole S.A.
ENGI.PA|Engie SA
ORA.PA|Orange S.A.
RNO.PA|Renault SA
ML.PA|Compagnie Générale des Établissements Michelin Société en commandite par actions
BN.PA|Danone S.A.
RI.PA|Pernod Ricard SA
SGO.PA|Compagnie de Saint-Gobain S.A.
LR.PA|Legrand SA
DSY.PA|Dassault Systèmes SE
STMPA.PA|STMicroelectronics N.V.
PUB.PA|Publicis Groupe S.A.
VIE.PA|Veolia Environnement SA
CA.PA|Carrefour SA
AM.PA|Dassault Aviation société anonyme
ALO.PA|Alstom SA
NVDA|NVIDIA Corporation
AAPL|Apple Inc.
MSFT|Microsoft Corporation
GOOGL|Alphabet Inc.
AMZN|Amazon.com, Inc.
META|Meta Platforms, Inc.
AVGO|Broadcom Inc.
BRK-B|Berkshire Hathaway Inc.
TSLA|Tesla, Inc.
JPM|JPMorgan Chase & Co.
LLY|Eli Lilly and Company
V|Visa Inc.
MA|Mastercard Incorporated
WMT|Walmart Inc.
COST|Costco Wholesale Corporation
ORCL|Oracle Corporation
NFLX|Netflix, Inc.
XOM|ExxonMobil Holdings Corporation
CVX|Chevron Corporation
JNJ|Johnson & Johnson
UNH|UnitedHealth Group Incorporated
PG|The Procter & Gamble Company
HD|The Home Depot, Inc.
KO|The Coca-Cola Company
PEP|PepsiCo, Inc.
BAC|Bank of America Corporation
WFC|Wells Fargo & Company
C|Citigroup Inc.
GS|The Goldman Sachs Group, Inc.
MS|Morgan Stanley
BLK|BlackRock, Inc.
SCHW|The Charles Schwab Corporation
AXP|American Express Company
ABBV|AbbVie Inc.
MRK|Merck & Co., Inc.
PFE|Pfizer Inc.
TMO|Thermo Fisher Scientific Inc.
ABT|Abbott Laboratories
AMGN|Amgen Inc.
GILD|Gilead Sciences, Inc.
BMY|Bristol-Myers Squibb Company
MCD|McDonald's Corporation
SBUX|Starbucks Corporation
NKE|NIKE, Inc.
DIS|The Walt Disney Company
CMCSA|Comcast Corporation
T|AT&T Inc.
VZ|Verizon Communications Inc.
TMUS|T-Mobile US, Inc.
CRM|Salesforce, Inc.
ADBE|Adobe Inc.
AMD|Advanced Micro Devices, Inc.
INTC|Intel Corporation
QCOM|QUALCOMM Incorporated
TXN|Texas Instruments Incorporated
MU|Micron Technology, Inc.
AMAT|Applied Materials, Inc.
LRCX|Lam Research Corporation
KLAC|KLA Corporation
IBM|International Business Machines Corporation
CSCO|Cisco Systems, Inc.
NOW|ServiceNow, Inc.
PLTR|Palantir Technologies Inc.
SNOW|Snowflake Inc.
PANW|Palo Alto Networks, Inc.
CRWD|CrowdStrike Holdings, Inc.
UBER|Uber Technologies, Inc.
ABNB|Airbnb, Inc.
BKNG|Booking Holdings Inc.
PYPL|PayPal Holdings, Inc.
SHOP|Shopify Inc.
COIN|Coinbase Global, Inc.
HOOD|Robinhood Markets, Inc.
LMT|Lockheed Martin Corporation
RTX|RTX Corporation
NOC|Northrop Grumman Corporation
GD|General Dynamics Corporation
BA|The Boeing Company
LHX|L3Harris Technologies, Inc.
GE|GE Aerospace
GEV|GE Vernova Inc.
CAT|Caterpillar Inc.
DE|Deere & Company
HON|Honeywell International Inc.
MMM|3M Company
UPS|United Parcel Service, Inc.
FDX|FedEx Corporation
F|Ford Motor Company
GM|General Motors Company
RIVN|Rivian Automotive, Inc.
COP|ConocoPhillips
SLB|SLB N.V.
OXY|Occidental Petroleum Corporation
NEE|NextEra Energy, Inc.
DUK|Duke Energy Corporation
SO|The Southern Company
LIN|Linde plc
FCX|Freeport-McMoRan Inc.
NEM|Newmont Corporation
DOW|Dow Inc.
SMCI|Super Micro Computer, Inc.
DELL|Dell Technologies Inc.
ARM|Arm Holdings plc
MRVL|Marvell Technology, Inc.
SPOT|Spotify Technology S.A.
BABA|Alibaba Group Holding Limited
TSM|Taiwan Semiconductor Manufacturing Company Limited
BLDR|Builders FirstSource, Inc.
SPY|State Street SPDR S&P 500 ETF Trust
QQQ|Invesco QQQ Trust
GLD|SPDR Gold Shares
7203.T|Toyota Motor Corporation
8306.T|Mitsubishi UFJ Financial Group, Inc.
6758.T|Sony Group Corporation
9984.T|SoftBank Group Corp.
8035.T|Tokyo Electron Limited
6861.T|Keyence Corporation
9983.T|Fast Retailing Co., Ltd.
7974.T|Nintendo Co., Ltd.
7267.T|Honda Motor Co., Ltd.
7201.T|Nissan Motor Co., Ltd.
6501.T|Hitachi, Ltd.
6503.T|Mitsubishi Electric Corporation
6702.T|Fujitsu Limited
6752.T|Panasonic Holdings Corporation
6902.T|DENSO Corporation
6954.T|Fanuc Corporation
6981.T|Murata Manufacturing Co., Ltd.
7011.T|Mitsubishi Heavy Industries, Ltd.
7012.T|Kawasaki Heavy Industries, Ltd.
7013.T|IHI Corporation
7751.T|Canon Inc.
8001.T|ITOCHU Corporation
8031.T|Mitsui & Co., Ltd.
8058.T|Mitsubishi Corporation
8316.T|Sumitomo Mitsui Financial Group, Inc.
8411.T|Mizuho Financial Group, Inc.
8766.T|Tokio Marine Holdings, Inc.
9432.T|NTT, Inc.
9433.T|KDDI Corporation
4063.T|Shin-Etsu Chemical Co., Ltd.
4502.T|Takeda Pharmaceutical Company Limited
4568.T|Daiichi Sankyo Company, Limited
2914.T|Japan Tobacco Inc.
6098.T|Recruit Holdings Co., Ltd.
EMAAR.AE|Emaar Properties PJSC
EMAARDEV.AE|Emaar Development PJSC
DIB.AE|Dubai Islamic Bank P.J.S.C.
EMIRATESNBD.AE|Emirates NBD Bank PJSC
DEWA.AE|Dubai Electricity and Water Authority (PJSC)
SALIK.AE|Salik Company P.J.S.C.
TECOM.AE|TECOM Group PJSC
PARKIN.AE|Parkin Company P.J.S.C.
DFM.AE|Dubai Financial Market P.J.S.C.
AIRARABIA.AE|Air Arabia PJSC
MASQ.AE|Mashreqbank PSC
CBD.AE|Commercial Bank of Dubai PSC
TALABAT.AE|Talabat Holding plc
2222.SR|Saudi Arabian Oil Company
1120.SR|Al Rajhi Banking and Investment Corporation
1180.SR|The Saudi National Bank
7010.SR|Saudi Telecom Company
2010.SR|Saudi Basic Industries Corporation
2082.SR|ACWA Power Company
1150.SR|Alinma Bank
1211.SR|Saudi Arabian Mining Company (Maaden)
7203.SR|Elm Company
4013.SR|Dr. Sulaiman Al Habib Medical Services Group Company
5110.SR|Saudi Energy Company
1010.SR|Riyad Bank
2280.SR|Almarai Company
4280.SR|Kingdom Holding Company
QNBK.QA|Qatar National Bank (Q.P.S.C.)
IQCD.QA|Industries Qatar Q.P.S.C.
QIBK.QA|Qatar Islamic Bank (Q.P.S.C.)
ORDS.QA|Ooredoo Q.P.S.C.
QGTS.QA|Qatar Gas Transport Company Limited (Nakilat) (QPSC)
NBK.KW|National Bank of Kuwait S.A.K.P.
KFH.KW|Kuwait Finance House K.S.C.P.
ZAIN.KW|Mobile Telecommunications Company K.S.C.P.
BOUBYAN.KW|Boubyan Bank K.S.C.P.
NESN.SW|Nestlé S.A.
RO.SW|Roche Holding AG
NOVN.SW|Novartis AG
UBSG.SW|UBS Group AG
ABBN.SW|ABB Ltd
ZURN.SW|Zurich Insurance Group AG
CFR.SW|Compagnie Financière Richemont SA
SREN.SW|Swiss Re AG
HOLN.SW|Holcim AG
LONN.SW|Lonza Group AG
SIKA.SW|Sika AG
GIVN.SW|Givaudan SA
SLHN.SW|Swiss Life Holding AG
SCMN.SW|Swisscom AG
GEBN.SW|Geberit AG
LOGN.SW|Logitech International S.A.
PGHN.SW|Partners Group Holding AG
BAER.SW|Julius Bär Gruppe AG
UHR.SW|The Swatch Group AG
ASML.AS|ASML Holding N.V.
PRX.AS|Prosus N.V.
INGA.AS|ING Groep N.V.
ADYEN.AS|Adyen N.V.
HEIA.AS|Heineken N.V.
AD.AS|Koninklijke Ahold Delhaize N.V.
PHIA.AS|Koninklijke Philips N.V.
ASM.AS|ASM International NV
WKL.AS|Wolters Kluwer N.V.
NN.AS|NN Group N.V.
KPN.AS|Koninklijke KPN N.V.
ABN.AS|ABN AMRO Bank N.V.
UCG.MI|UniCredit S.p.A.
ISP.MI|Intesa Sanpaolo S.p.A.
RACE.MI|Ferrari N.V.
ENEL.MI|Enel SpA
ENI.MI|Eni S.p.A.
G.MI|Assicurazioni Generali S.p.A.
STLAM.MI|Stellantis N.V.
LDO.MI|Leonardo S.p.a.
PST.MI|Poste Italiane S.p.A.
PRY.MI|Prysmian S.p.A.
MONC.MI|Moncler S.p.A.
ITX.MC|Industria de Diseño Textil, S.A.
SAN.MC|Banco Santander, S.A.
IBE.MC|Iberdrola, S.A.
BBVA.MC|Banco Bilbao Vizcaya Argentaria, S.A.
TEF.MC|Telefónica, S.A.
AMS.MC|Amadeus IT Group, S.A.
REP.MC|Repsol, S.A.
CABK.MC|CaixaBank, S.A.
FER.MC|Ferrovial N.V.
AENA.MC|Aena S.M.E., S.A.
IDR.MC|Indra Sistemas, S.A.
ATCO-A.ST|Atlas Copco AB (publ)
INVE-B.ST|Investor AB (publ)
VOLV-B.ST|AB Volvo (publ)
ERIC-B.ST|Telefonaktiebolaget LM Ericsson (publ)
SEB-A.ST|Skandinaviska Enskilda Banken AB (publ)
HM-B.ST|H & M Hennes & Mauritz AB (publ)
SAAB-B.ST|Saab AB (publ)
ASSA-B.ST|ASSA ABLOY AB (publ)
SAND.ST|Sandvik AB (publ)
SWED-A.ST|Swedbank AB (publ)
NOVO-B.CO|Novo Nordisk A/S
DSV.CO|DSV A/S
MAERSK-B.CO|A.P. Møller - Mærsk A/S
VWS.CO|Vestas Wind Systems A/S
ORSTED.CO|Ørsted A/S
CARL-B.CO|Carlsberg A/S
DANSKE.CO|Danske Bank A/S
EQNR.OL|Equinor ASA
DNB.OL|DNB Bank ASA
TEL.OL|Telenor ASA
NHY.OL|Norsk Hydro ASA
AKRBP.OL|Aker BP ASA
KOG.OL|Kongsberg Gruppen ASA
YAR.OL|Yara International ASA
MOWI.OL|Mowi ASA
NOKIA.HE|Nokia Oyj
NESTE.HE|Neste Oyj
KNEBV.HE|KONE Oyj
SAMPO.HE|Sampo Oyj
FORTUM.HE|Fortum Oyj
UPM.HE|UPM-Kymmene Oyj
ABI.BR|Anheuser-Busch InBev SA/NV
KBC.BR|KBC Group NV
UCB.BR|UCB SA
ARGX.BR|argenx SE
SOLB.BR|Solvay SA
RYA.IR|Ryanair Holdings plc
KRZ.IR|Kerry Group plc
A5G.IR|AIB Group plc
BIRG.IR|Bank of Ireland Group plc
EBS.VI|Erste Group Bank AG
OMV.VI|OMV Aktiengesellschaft
VER.VI|VERBUND AG
RBI.VI|Raiffeisen Bank International AG
ANDR.VI|Andritz AG
VOE.VI|Voestalpine AG
PKO.WA|Powszechna Kasa Oszczednosci Bank Polski Spólka Akcyjna
PKN.WA|Orlen S.A.
PZU.WA|Powszechny Zaklad Ubezpieczen SA
PEO.WA|Bank Polska Kasa Opieki S.A.
CDR.WA|CD Projekt Red S.A.
ALE.WA|Allegro.eu S.A.
LPP.WA|LPP SA
KGH.WA|KGHM Polska Miedz S.A.
GALP.LS|Galp Energia, SGPS, S.A.
EDP.LS|EDP, S.A.
JMT.LS|Jerónimo Martins, SGPS, S.A.
ETE.AT|National Bank of Greece S.A.
CEZ.PR|CEZ, a. s.
OTP.BD|OTP Bank Nyrt.
0700.HK|Tencent Holdings Limited
600519.SS|Kweichow Moutai Co., Ltd.
1398.HK|Industrial and Commercial Bank of China Limited
9988.HK|Alibaba Group Holding Limited
0939.HK|China Construction Bank Corporation
1211.HK|BYD Company Limited
3690.HK|Meituan
0857.HK|PetroChina Company Limited
1810.HK|Xiaomi Corporation
9618.HK|JD.com, Inc.
9999.HK|NetEase, Inc.
2318.HK|Ping An Insurance (Group) Company of China, Ltd.
0941.HK|China Mobile Limited
0883.HK|CNOOC Limited
300750.SZ|Contemporary Amperex Technology Co., Limited
0005.HK|HSBC Holdings plc
1299.HK|AIA Group Limited
0388.HK|Hong Kong Exchanges and Clearing Limited
0016.HK|Sun Hung Kai Properties Limited
0001.HK|CK Hutchison Holdings Limited
0002.HK|CLP Holdings Limited
RELIANCE.NS|Reliance Industries Limited
HDFCBANK.NS|HDFC Bank Limited
TCS.NS|Tata Consultancy Services Limited
BHARTIARTL.NS|Bharti Airtel Limited
ICICIBANK.NS|ICICI Bank Limited
INFY.NS|Infosys Limited
SBIN.NS|State Bank of India
ITC.NS|ITC Limited
LT.NS|Larsen & Toubro Limited
HAL.NS|Hindustan Aeronautics Limited
MARUTI.NS|Maruti Suzuki India Limited
ADANIENT.NS|Adani Enterprises Limited
TITAN.NS|Titan Company Limited
005930.KS|Samsung Electronics Co., Ltd.
000660.KS|SK hynix Inc.
373220.KS|LG Energy Solution, Ltd.
207940.KS|Samsung Biologics Co.,Ltd.
005380.KS|Hyundai Motor Company
035420.KS|NAVER Corporation
000270.KS|Kia Corporation
012450.KS|Hanwha Aerospace Co., Ltd.
2330.TW|Taiwan Semiconductor Manufacturing Company Limited
2317.TW|Hon Hai Precision Industry Co., Ltd.
2454.TW|MediaTek Inc.
2308.TW|Delta Electronics, Inc.
2412.TW|Chunghwa Telecom Co., Ltd.
D05.SI|DBS Group Holdings Ltd
O39.SI|Oversea-Chinese Banking Corporation Limited
U11.SI|United Overseas Bank Limited
Z74.SI|Singapore Telecommunications Limited
C6L.SI|Singapore Airlines Limited
S63.SI|Singapore Technologies Engineering Ltd
BBCA.JK|PT Bank Central Asia Tbk
BBRI.JK|PT Bank Rakyat Indonesia (Persero) Tbk
BMRI.JK|PT Bank Mandiri (Persero) Tbk
TLKM.JK|Perusahaan Perseroan (Persero) PT Telekomunikasi Indonesia Tbk
ASII.JK|PT Astra International Tbk
1155.KL|Malayan Banking Berhad
PTT.BK|PTT Public Company Limited
RY.TO|Royal Bank of Canada
SHOP.TO|Shopify Inc.
TD.TO|The Toronto-Dominion Bank
ENB.TO|Enbridge Inc.
BN.TO|Brookfield Corporation Ltd.
CNQ.TO|Canadian Natural Resources Limited
CNR.TO|Canadian National Railway Company
BMO.TO|Bank of Montreal
BBD-B.TO|Bombardier Inc.
AC.TO|Air Canada
CBA.AX|Commonwealth Bank of Australia
BHP.AX|BHP Group Limited
CSL.AX|CSL Limited
NAB.AX|National Australia Bank Limited
WBC.AX|Westpac Banking Corporation
ANZ.AX|ANZ Group Holdings Limited
WES.AX|Wesfarmers Limited
MQG.AX|Macquarie Group Limited
RIO.AX|Rio Tinto Group
WOW.AX|Woolworths Group Limited
FMG.AX|Fortescue Ltd
PETR4.SA|Petróleo Brasileiro S.A. - Petrobras
ITUB4.SA|Itaú Unibanco Holding S.A.
VALE3.SA|Vale S.A.
BBDC4.SA|Banco Bradesco S.A.
ABEV3.SA|Ambev S.A.
BBAS3.SA|Banco do Brasil S.A.
WEGE3.SA|WEG S.A.
EMBJ3.SA|Embraer S.A.
WALMEX.MX|Wal-Mart de México, S.A.B. de C.V.
AMXB.MX|América Móvil, S.A.B. de C.V.
GFNORTEO.MX|Grupo Financiero Banorte, S.A.B. de C.V.
FEMSAUBD.MX|Fomento Económico Mexicano, S.A.B. de C.V.
GMEXICOB.MX|Grupo México, S.A.B. de C.V.
CEMEXCPO.MX|CEMEX, S.A.B. de C.V.
NPN.JO|Naspers Limited
FSR.JO|FirstRand Limited
SBK.JO|Standard Bank Group Limited
MTN.JO|MTN Group Limited
AGL.JO|Anglo American plc
SOL.JO|Sasol Limited
ASELS.IS|ASELSAN Elektronik Sanayi ve Ticaret Anonim Sirketi
THYAO.IS|Türk Hava Yollari Anonim Ortakligi
KCHOL.IS|Koç Holding A.S.
BIMAS.IS|BIM Birlesik Magazalar A.S.
GARAN.IS|Turkiye Garanti Bankasi A.S.
AKBNK.IS|Akbank T.A.S.
TUPRS.IS|Türkiye Petrol Rafinerileri A.S.
TEVA.TA|Teva Pharmaceutical Industries Limited
LUMI.TA|Bank Leumi le-Israel B.M.
POLI.TA|Bank Hapoalim B.M.
ESLT.TA|Elbit Systems Ltd.
NICE.TA|NICE Ltd.
ICL.TA|ICL Group Ltd
YPF|YPF Sociedad Anónima
MELI|MercadoLibre, Inc.
GGAL|Grupo Financiero Galicia S.A.
PAM|Pampa Energía S.A.
`;
