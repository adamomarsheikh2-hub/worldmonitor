// Asteria Sentinel — UAE-focused intelligence layer.
// Filters apply to both the globe and the news feed.
import type {
  ActionTone,
  Briefs,
  SectorNote,
  SectorStatus,
  UaeFilter,
} from '../types';

export const SIGNAL_FILTERS: UaeFilter[] = [
  { key: 'gain', label: 'Information Gain', short: 'Gain' },
  { key: 'deal', label: 'Business Deal', short: 'Deal' },
  { key: 'invest', label: 'Investment', short: 'Invest' },
  { key: 'trade', label: 'Export / Import', short: 'Trade' },
  { key: 'partner', label: 'Partnership', short: 'Partner' },
  { key: 'risk', label: 'Risk to Monitor', short: 'Risk' },
  { key: 'diplo', label: 'Diplomatic', short: 'Diplomatic' },
  { key: 'strategic', label: 'Strategic Opportunity', short: 'Strategic' },
  { key: 'high', label: 'High-Priority Only', short: 'High Priority' },
];

// Suggested-action vocabulary -> visual tone.
export const ACTION_TONE: ActionTone = {
  Invest: 'green',
  Partner: 'green',
  Contact: 'green',
  Monitor: 'yellow',
  'Urgent Review': 'red',
  Avoid: 'red',
};

const sect = (k: string, v: SectorStatus, note: string): SectorNote => ({ k, v, note });

// Per-country UAE intelligence brief (keyed by country name). Hand-written and
// unsourced: CountryView renders only `sectors` (labelled Illustrative) and
// `agreements`; situation / risk / deal / action text is not shown anywhere.
export const BRIEF: Briefs = {
  'United Arab Emirates': {
    situation:
      'Stable, high-growth and diversifying fast. Surplus sovereign liquidity, AAA institutions and an aggressive non-oil agenda make the UAE the reference market for the region.',
    relevance: 'Home market — the lens through which every other country is scored.',
    trade:
      'Core hub. Re-export gateway for the Gulf, Africa and South Asia; deepening corridors with India, KSA and East Asia.',
    investment:
      'Domestic deployment via ADQ, Mubadala and ADIA; co-investment appetite across AI, energy and logistics.',
    risk: 'Low',
    deal: 'High',
    action: 'Partner',
    relevanceLevel: 'Home',
    sectors: [
      sect('Energy', 'Strong', 'ADNOC downstream + renewables via Masdar'),
      sect('AI', 'Strong', 'G42, sovereign compute'),
      sect('Logistics', 'Strong', 'DP World, Etihad Rail'),
      sect('Tourism', 'Strong', 'Record arrivals, DXB throughput'),
      sect('Real Estate', 'Strong', 'Sustained price growth'),
      sect('Defense', 'Developing', 'EDGE Group consolidation'),
      sect('Finance', 'Strong', 'DIFC + ADGM dual hubs'),
      sect('Food Security', 'Developing', 'Agri-tech & strategic reserves'),
    ],
    tags: ['gain', 'deal', 'invest', 'trade', 'partner', 'diplo', 'strategic', 'high'],
  },
  'Saudi Arabia': {
    situation:
      'Vision 2030 in full deployment. The largest sovereign capital programme on earth, but execution risk and competition with the UAE for regional HQs are real.',
    relevance:
      'High — partner and competitor. KSA both absorbs UAE capital and competes for the same mandates.',
    trade:
      'Largest GCC trade partner; land corridor and shared supply chains. Watch RHQ mandate diverting flows from Dubai.',
    investment: 'PIF co-investment dialogue live; giga-project supply contracts open to UAE firms.',
    risk: 'Medium',
    deal: 'High',
    action: 'Partner',
    relevanceLevel: 'High',
    sectors: [
      sect('Energy', 'Strong', 'Aramco, ACWA Power renewables'),
      sect('AI', 'Strong', 'Humain sovereign AI, $40B'),
      sect('Logistics', 'Developing', 'Land-bridge & port build-out'),
      sect('Tourism', 'Developing', 'NEOM, Red Sea, AlUla'),
      sect('Real Estate', 'Strong', 'Giga-project pipeline'),
      sect('Defense', 'Developing', 'Localisation drive (SAMI)'),
      sect('Finance', 'Developing', 'Tadawul deepening'),
      sect('Food Security', 'Developing', 'SALIC overseas farmland'),
    ],
    tags: ['gain', 'deal', 'invest', 'trade', 'partner', 'risk', 'diplo', 'strategic', 'high'],
  },
  Singapore: {
    situation:
      "Asia's most stable wealth gateway. Rule of law, neutrality and unrivalled family-office density. A model and a magnet — not a rival.",
    relevance: 'High — capital bridge to Asia and a benchmark for ADGM/DIFC family-office policy.',
    trade: 'Key Asian re-export node; complementary rather than competitive with UAE flows.',
    investment: 'Temasek/GIC co-investment relationships; conduit for UAE capital into SE Asia.',
    risk: 'Low',
    deal: 'Medium',
    action: 'Partner',
    relevanceLevel: 'High',
    sectors: [
      sect('Energy', 'Developing', 'Transition & carbon trading'),
      sect('AI', 'Strong', 'Sea AI, govtech deployment'),
      sect('Logistics', 'Strong', "PSA, world's busiest transshipment"),
      sect('Tourism', 'Strong', 'MICE & premium travel'),
      sect('Real Estate', 'Developing', 'Tight, high-value market'),
      sect('Defense', 'Developing', 'Advanced, low UAE overlap'),
      sect('Finance', 'Strong', '2,400+ family offices'),
      sect('Food Security', 'Developing', "'30 by 30' agri-tech push"),
    ],
    tags: ['gain', 'invest', 'partner', 'diplo', 'strategic', 'high'],
  },
  'United States of America': {
    situation:
      'Deepest capital and innovation markets on earth, with renewed appetite for Gulf sovereign capital in AI and infrastructure. Political and regulatory variability is the main watch-item.',
    relevance:
      'High — primary destination for UAE sovereign deployment in AI, compute and infrastructure.',
    trade: 'Major partner; advanced-tech export controls are the key constraint to manage.',
    investment:
      'Mubadala/ADIA active LP and direct; frontier-AI and data-centre rounds open to UAE anchors.',
    risk: 'Medium',
    deal: 'High',
    action: 'Invest',
    relevanceLevel: 'High',
    sectors: [
      sect('Energy', 'Strong', 'LNG, grid, nuclear restart'),
      sect('AI', 'Strong', 'Frontier labs, compute partners'),
      sect('Logistics', 'Developing', 'Re-shoring & automation'),
      sect('Tourism', 'Developing', 'Stable inbound'),
      sect('Real Estate', 'Developing', 'Selective CRE recovery'),
      sect('Defense', 'Strong', 'Primes & defense-tech'),
      sect('Finance', 'Strong', 'Deepest private-capital pools'),
      sect('Food Security', 'Developing', 'Agri-tech leadership'),
    ],
    tags: ['gain', 'deal', 'invest', 'partner', 'risk', 'strategic', 'high'],
  },
  Switzerland: {
    situation:
      'Discreet, stable private-banking heritage defending its edge against Gulf and Asian hubs. Slow growth but unmatched custody and structuring trust.',
    relevance: 'Medium — custody, wealth-structuring and a booking centre for UAE principals.',
    trade: 'Modest goods trade; high-value services, pharma and precision exports.',
    investment: 'Partners Group / Pictet relationships; conservative co-investment posture.',
    risk: 'Low',
    deal: 'Medium',
    action: 'Monitor',
    relevanceLevel: 'Medium',
    sectors: [
      sect('Energy', 'Developing', 'Transition finance'),
      sect('AI', 'Developing', 'ETH spin-outs, trustworthy AI'),
      sect('Logistics', 'Developing', 'Niche, high-value'),
      sect('Tourism', 'Strong', 'Premium inbound'),
      sect('Real Estate', 'Developing', 'Stable, tightly held'),
      sect('Defense', 'Developing', 'Precision components'),
      sect('Finance', 'Strong', 'Private banking & custody'),
      sect('Food Security', 'Developing', 'Limited domestic scope'),
    ],
    tags: ['gain', 'invest', 'partner', 'diplo', 'high'],
  },
  'United Kingdom': {
    situation:
      'Deep, mature markets recalibrating amid a wealth-mobility shift. Non-dom changes are pushing some principals toward the Gulf — an opportunity for the UAE.',
    relevance:
      'High — capital-markets depth, and a direct beneficiary-of-outflows opportunity for Abu Dhabi and Dubai.',
    trade: 'Strong services and investment ties; CEPA-style deepening under discussion.',
    investment: 'CVC/Index relationships; take-private discounts and pre-IPO access.',
    risk: 'Medium',
    deal: 'High',
    action: 'Contact',
    relevanceLevel: 'High',
    sectors: [
      sect('Energy', 'Developing', 'North Sea transition, nuclear'),
      sect('AI', 'Strong', 'DeepMind, Wayve, Synthesia'),
      sect('Logistics', 'Developing', 'Freeports build-out'),
      sect('Tourism', 'Strong', 'Resilient premium inbound'),
      sect('Real Estate', 'Strong', 'Prime London for relocating wealth'),
      sect('Defense', 'Strong', 'BAE, defense-tech base'),
      sect('Finance', 'Strong', 'Global capital-markets hub'),
      sect('Food Security', 'Developing', 'Agri-tech & imports'),
    ],
    tags: ['gain', 'deal', 'invest', 'trade', 'partner', 'risk', 'diplo', 'strategic', 'high'],
  },
  India: {
    situation:
      "Fastest-growing major economy with a surging IPO pipeline and new-wealth formation at scale. The UAE's CEPA partner and a top strategic corridor.",
    relevance:
      'High — CEPA partner, top remittance and trade corridor, and a rising co-investment destination.',
    trade: 'CEPA in force — non-oil trade scaling toward $100B target; GIFT City links to ADGM.',
    investment:
      'Sovereign commitments to infrastructure and renewables; pre-IPO and growth access via Peak XV, Premji.',
    risk: 'Medium',
    deal: 'High',
    action: 'Invest',
    relevanceLevel: 'High',
    sectors: [
      sect('Energy', 'Strong', 'Renewables & green-hydrogen build-out'),
      sect('AI', 'Developing', 'Sarvam, Krutrim, services scale'),
      sect('Logistics', 'Strong', 'Ports, corridors, IMEC link'),
      sect('Tourism', 'Developing', 'Fast-rising outbound to UAE'),
      sect('Real Estate', 'Developing', 'Urbanisation demand'),
      sect('Defense', 'Developing', 'Indigenisation drive'),
      sect('Finance', 'Strong', 'Record IPO pipeline, GIFT City'),
      sect('Food Security', 'Strong', 'Key UAE food-supply partner'),
    ],
    tags: ['gain', 'deal', 'invest', 'trade', 'partner', 'diplo', 'strategic', 'high'],
  },
};

export const REGIONS: string[] = [
  'All Regions',
  'Middle East',
  'Asia-Pacific',
  'Europe',
  'North America',
];
