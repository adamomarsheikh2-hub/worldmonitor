// UI constants ported from the prototype's Component class.
import type { OppCategory } from '../types';

export type SectionKey = 'opportunities' | 'signals' | 'intel' | 'snapshot' | 'relationships';

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: 'opportunities', label: 'Opportunities' },
  { key: 'signals', label: 'Live Market Signals' },
  { key: 'intel', label: 'Financial Centre Intelligence' },
  { key: 'snapshot', label: 'Market Snapshot' },
  { key: 'relationships', label: 'Relationship Intelligence' },
];

export const OPP_ORDER: OppCategory[] = [
  'Companies',
  'Family Offices',
  'Asset Managers',
  'Hedge Funds',
  'Private Equity Firms',
  'Venture Capital Firms',
  'Digital Asset Companies',
  'AI Companies',
  'FinTech Companies',
  'High-Growth Companies',
];

// [country, date, detail]
export const UPCOMING: [string, string, string][] = [
  ['Saudi Arabia', 'Jul 2026', 'FII closed session · PIF leadership'],
  ['United Arab Emirates', 'Sep 2026', 'ADQ co-investment review · Abu Dhabi'],
  ['Singapore', 'Oct 2026', 'Family-office summit keynote'],
  ['India', 'Nov 2026', 'Mumbai investor roundtable'],
];

// [country, ago]
export const UPDATES: [string, string][] = [
  ['United Arab Emirates', '2h ago'],
  ['Saudi Arabia', '5h ago'],
  ['United States of America', '1d ago'],
  ['Singapore', '1d ago'],
  ['India', '2d ago'],
  ['United Kingdom', '3d ago'],
  ['Switzerland', '4d ago'],
];

// localStorage keys (preserved from the prototype for continuity).
export const LS_THEME = 'uaeHubTheme';
export const LS_SAVED = 'uaeHubSaved';
export const LS_PRIO = 'uaeHubPrio';
