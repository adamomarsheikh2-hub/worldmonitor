// Build the per-country dossier feeds (Live Market Signals, Financial Centre
// Intelligence, Agreements) from real news articles.
import { articleType, monthYear, topSector } from './score';
import type { Agreement, IntelItem, NewsItem, RawArticle, Signal } from '../types';

export function buildSignals(articles: RawArticle[], max = 6): Signal[] {
  return articles.slice(0, max).map((a) => ({
    date: monthYear(a.publishedMs),
    type: articleType(a.title),
    title: a.title,
    detail: `${topSector(a.title)} · via ${a.source}`,
  }));
}

export function buildIntelligence(articles: RawArticle[], max = 5): IntelItem[] {
  return articles.slice(0, max).map((a) => ({
    date: monthYear(a.publishedMs),
    category: articleType(a.title),
    title: a.title,
    detail: `Regulatory / policy development · via ${a.source}`,
  }));
}

/** Diplomatic/partnership items from the country's scored feed become "agreements". */
export function buildAgreements(items: NewsItem[], max = 3): Agreement[] {
  return items
    .filter((n) => n.tags.includes('diplo') || n.tags.includes('partner'))
    .slice(0, max)
    .map((n) => ({ date: n.date, text: n.headline }));
}
