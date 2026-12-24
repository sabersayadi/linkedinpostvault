import { effectiveTags } from './tags';
import type { SavedItem } from './types';

export type LibrarySort = 'relevance' | 'newest' | 'oldest' | 'reminder';
export type LibraryFilter = 'all' | 'task' | 'reminder' | 'screenshot';

export interface ParsedQuery {
  raw: string;
  terms: string[];
  phrases: string[];
  excluded: string[];
  tags: string[];
  authors: string[];
  flags: {
    task?: boolean;
    reminder?: boolean;
    screenshot?: boolean;
    open?: boolean;
    done?: boolean;
    note?: boolean;
    ocr?: boolean;
    ai?: boolean;
  };
}

export interface SearchOptions {
  tag?: string | null;
  filter?: LibraryFilter;
  withinDays?: number | null;
  sort?: LibrarySort;
  now?: number;
}

export interface SearchHit {
  item: SavedItem;
  score: number;
  matchedFields: string[];
}

/** Parse a search box query: `tag:pricing "cold email" is:task -job from:Maya`. */
export function parseQuery(raw: string): ParsedQuery {
  const parsed: ParsedQuery = {
    raw,
    terms: [],
    phrases: [],
    excluded: [],
    tags: [],
    authors: [],
    flags: {},
  };
  const re = /([a-zA-Z]+):"([^"]+)"|([a-zA-Z]+):(\S+)|"([^"]+)"|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw))) {
    if (match[1] && match[2] !== undefined) {
      applyPrefix(parsed, match[1].toLowerCase(), match[2]);
    } else if (match[3] && match[4] !== undefined) {
      applyPrefix(parsed, match[3].toLowerCase(), match[4]);
    } else if (match[5] !== undefined) {
      const phrase = match[5].trim().toLowerCase();
      if (phrase) parsed.phrases.push(phrase);
    } else if (match[6] !== undefined) {
      const token = match[6].trim();
      if (!token) continue;
      if (token.startsWith('#') && token.length > 1) {
        parsed.tags.push(token.slice(1).toLowerCase());
      } else if (token.startsWith('-') && token.length > 1) {
        parsed.excluded.push(token.slice(1).toLowerCase());
      } else {
        parsed.terms.push(token.toLowerCase());
      }
    }
  }
  return parsed;
}

function applyPrefix(parsed: ParsedQuery, prefix: string, value: string): void {
  const v = value.trim().toLowerCase();
  if (!v) return;
  switch (prefix) {
    case 'tag':
    case 'tags':
      parsed.tags.push(v.replace(/^#/, ''));
      break;
    case 'from':
    case 'author':
      parsed.authors.push(v);
      break;
    case 'is':
    case 'has':
      if (v === 'task') parsed.flags.task = true;
      else if (v === 'reminder') parsed.flags.reminder = true;
      else if (v === 'screenshot' || v === 'image') parsed.flags.screenshot = true;
      else if (v === 'open' || v === 'todo') parsed.flags.open = true;
      else if (v === 'done' || v === 'complete' || v === 'completed') parsed.flags.done = true;
      else if (v === 'note') parsed.flags.note = true;
      else if (v === 'ocr' || v === 'text') parsed.flags.ocr = true;
      else if (v === 'ai') parsed.flags.ai = true;
      break;
    default:
      // Unknown prefix is treated as ordinary text so searches never silently fail.
      parsed.terms.push(`${prefix}:${value}`.toLowerCase());
  }
}

export function hasStructuredQuery(parsed: ParsedQuery): boolean {
  return (
    parsed.terms.length > 0 ||
    parsed.phrases.length > 0 ||
    parsed.tags.length > 0 ||
    parsed.authors.length > 0 ||
    parsed.excluded.length > 0 ||
    Object.values(parsed.flags).some(Boolean)
  );
}

export function highlightTerms(parsed: ParsedQuery): string[] {
  const all = [...parsed.phrases, ...parsed.terms];
  return [...new Set(all.filter((t) => t.length >= 2))].sort((a, b) => b.length - a.length);
}

export interface HighlightPart {
  text: string;
  match: boolean;
}

export function splitHighlight(text: string, terms: string[]): HighlightPart[] {
  const usable = terms.filter((t) => t.trim().length >= 2);
  if (usable.length === 0 || !text) return [{ text, match: false }];
  const pattern = usable.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  let re: RegExp;
  try {
    re = new RegExp(`(${pattern})`, 'giu');
  } catch {
    return [{ text, match: false }];
  }
  const parts: HighlightPart[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), match: false });
    parts.push({ text: match[0], match: true });
    last = match.index + match[0].length;
    if (match[0].length === 0) re.lastIndex += 1;
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts.length > 0 ? parts : [{ text, match: false }];
}

interface SearchFields {
  tags: string;
  author: string;
  notes: string;
  body: string;
  ocr: string;
  task: string;
  url: string;
  all: string;
}

function buildFields(item: SavedItem): SearchFields {
  const tags = effectiveTags(item).join(' ').toLowerCase();
  const author = `${item.author.name} ${item.author.headline ?? ''}`.toLowerCase();
  const notes = `${item.note} ${item.comment}`.toLowerCase();
  const body = `${item.text} ${item.kind === 'post' ? '' : `${item.pageTitle ?? ''} article page link`}`.toLowerCase();
  const ocr = (item.ocr?.text ?? '').toLowerCase();
  const task = item.task?.title?.toLowerCase() ?? '';
  const url = item.url.toLowerCase();
  return { tags, author, notes, body, ocr, task, url, all: [tags, author, notes, body, ocr, task, url].join(' ') };
}

const FIELD_WEIGHTS: Array<[keyof SearchFields, number, string]> = [
  ['tags', 7, 'tags'],
  ['author', 5, 'author'],
  ['notes', 3.8, 'note'],
  ['body', 3, 'post'],
  ['ocr', 2.4, 'screenshot text'],
  ['task', 2.2, 'task'],
  ['url', 1.2, 'link'],
];

function matchesFilters(item: SavedItem, parsed: ParsedQuery, options: SearchOptions, now: number): boolean {
  const f = parsed.flags;
  if (f.task && !item.task?.title) return false;
  if (f.reminder && !item.reminderAt) return false;
  if (f.screenshot && !item.hasScreenshot) return false;
  if (f.open && (!item.task?.title || item.task.done)) return false;
  if (f.done && (!item.task?.title || !item.task.done)) return false;
  if (f.note && !item.note.trim() && !item.comment.trim()) return false;
  if (f.ocr && !(item.ocr?.status === 'done' && item.ocr.text.trim())) return false;
  if (f.ai && item.ai?.status !== 'done' && !item.aiTags?.length) return false;

  if (options.filter === 'task' && !item.task?.title) return false;
  if (options.filter === 'reminder' && !item.reminderAt) return false;
  if (options.filter === 'screenshot' && !item.hasScreenshot) return false;
  if (options.withinDays && item.savedAt < now - options.withinDays * 86_400_000) return false;

  if (options.tag) {
    const wanted = options.tag.toLowerCase();
    const tags = effectiveTags(item).map((t) => t.toLowerCase());
    if (!tags.includes(wanted)) return false;
  }

  if (parsed.tags.length > 0) {
    const tags = effectiveTags(item).map((t) => t.toLowerCase());
    for (const wanted of parsed.tags) {
      if (!tags.some((tag) => tag === wanted || tag.includes(wanted))) return false;
    }
  }
  if (parsed.authors.length > 0) {
    const author = `${item.author.name} ${item.author.headline ?? ''}`.toLowerCase();
    for (const wanted of parsed.authors) {
      if (!author.includes(wanted)) return false;
    }
  }
  return true;
}

/** Search and filter saved items. Plain terms are AND-ed across all searchable fields. */
export function searchItems(items: SavedItem[], rawQuery: string, options: SearchOptions = {}): SearchHit[] {
  const now = options.now ?? Date.now();
  const parsed = parseQuery(rawQuery);
  const sort = options.sort ?? (hasStructuredQuery(parsed) && (parsed.terms.length > 0 || parsed.phrases.length > 0) ? 'relevance' : 'newest');
  const hits: SearchHit[] = [];

  for (const item of items) {
    if (!matchesFilters(item, parsed, options, now)) continue;
    const fields = buildFields(item);
    let score = 0;
    let ok = true;
    const matched = new Set<string>();

    for (const term of [...parsed.terms, ...parsed.phrases]) {
      let termScore = 0;
      for (const [key, weight, label] of FIELD_WEIGHTS) {
        if (fields[key].includes(term)) {
          termScore += weight;
          matched.add(label);
        }
      }
      if (termScore === 0) {
        ok = false;
        break;
      }
      score += termScore;
    }
    if (!ok) continue;

    for (const banned of parsed.excluded) {
      if (fields.all.includes(banned)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    // Small bonuses: tag/author hits rank first; recent items break ties.
    if (parsed.terms.length > 0 || parsed.phrases.length > 0) {
      score += effectiveTags(item).length > 0 ? 0.5 : 0;
      score += Math.max(0, 1 - (now - item.savedAt) / (1000 * 60 * 60 * 24 * 365)) * 0.5;
    }
    hits.push({ item, score, matchedFields: [...matched] });
  }

  hits.sort((a, b) => {
    if (sort === 'oldest') return a.item.savedAt - b.item.savedAt;
    if (sort === 'reminder') {
      const ar = a.item.reminderAt ?? Number.MAX_SAFE_INTEGER;
      const br = b.item.reminderAt ?? Number.MAX_SAFE_INTEGER;
      return ar - br || b.item.savedAt - a.item.savedAt;
    }
    if (sort === 'relevance') {
      if (Math.abs(b.score - a.score) > 0.001) return b.score - a.score;
      return b.item.savedAt - a.item.savedAt;
    }
    return b.item.savedAt - a.item.savedAt;
  });

  return hits;
}

export interface TagStat {
  label: string;
  count: number;
  manualCount: number;
  autoCount: number;
}

/** Count visible tags across items, preserving manual casing when available. */
export function collectTagStats(items: SavedItem[]): TagStat[] {
  const stats = new Map<string, TagStat>();
  for (const item of items) {
    const manual = new Set(item.manualTags.map((t) => t.toLowerCase()));
    const auto = new Map<string, string>();
    for (const t of [...(item.autoTags ?? []), ...(item.aiTags ?? [])]) auto.set(t.label.toLowerCase(), t.label);
    for (const tag of effectiveTags(item)) {
      const key = tag.toLowerCase();
      let stat = stats.get(key);
      if (!stat) {
        stat = { label: tag, count: 0, manualCount: 0, autoCount: 0 };
        stats.set(key, stat);
      }
      stat.count += 1;
      if (manual.has(key)) stat.manualCount += 1;
      else if (auto.has(key)) stat.autoCount += 1;
    }
  }
  return [...stats.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
