export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'in';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_PALETTES = [
  ['#1e3a8a', '#3b82f6'],
  ['#4c1d95', '#8b5cf6'],
  ['#064e3b', '#10b981'],
  ['#7c2d12', '#f97316'],
  ['#831843', '#ec4899'],
  ['#164e63', '#06b6d4'],
  ['#3f3f46', '#a1a1aa'],
  ['#713f12', '#eab308'],
  ['#1e293b', '#64748b'],
];

export function avatarGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const [a, b] = AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
  return `linear-gradient(135deg, ${a}, ${b})`;
}

const DAY = 24 * 60 * 60 * 1000;

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayDiff(ts: number, now: number): number {
  return Math.round((startOfDay(ts) - startOfDay(now)) / DAY);
}

export function formatRelativeTime(ts: number, now = Date.now()): string {
  const diff = now - ts;
  if (diff < 45_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))}m ago`;
  if (diff < 86_400_000) return `${Math.max(1, Math.round(diff / 3_600_000))}h ago`;
  const days = dayDiff(ts, now);
  if (days === -1) return 'Yesterday';
  if (days < -1 && days > -7) return `${-days}d ago`;
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(ts: number, now = Date.now()): string {
  const diff = dayDiff(ts, now);
  const time = formatTime(ts);
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Tomorrow, ${time}`;
  if (diff === -1) return `Yesterday, ${time}`;
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const date = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${date}, ${time}`;
}

export function formatDueDate(ts: number, now = Date.now()): string {
  const diff = dayDiff(ts, now);
  if (diff < 0) {
    const d = new Date(ts);
    return `Overdue · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  return `Due ${new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
}

export function formatLongDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Value for <input type="datetime-local"> in the user's local timezone. */
export function toDatetimeLocal(ts: number | null | undefined): string {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocal(value: string): number | null {
  if (!value) return null;
  const ts = new Date(value).getTime();
  return Number.isFinite(ts) ? ts : null;
}

export function toDateInput(ts: number | null | undefined): string {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Date-only values are stored at 5pm local time so "due today" stays true all day. */
export function fromDateInput(value: string): number | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 17, 0, 0, 0).getTime();
}

/** Tomorrow at 9:00 local time. */
export function tomorrowMorning(now = Date.now()): number {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

/** Next Monday at 9:00 local time (or this Monday if it's still ahead). */
export function nextMondayMorning(now = Date.now()): number {
  const d = new Date(now);
  const day = d.getDay();
  let delta = (8 - day) % 7;
  if (delta === 0) delta = 7;
  d.setDate(d.getDate() + delta);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

export function todayAt(hour: number, now = Date.now()): number {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

/** First sentence or two, trimmed for previews. */
export function localSummary(text: string, max = 190): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= max) return clean;
  const sentences = clean.match(/[^.!?]+[.!?]+/g) ?? [];
  let out = '';
  for (const sentence of sentences) {
    if ((out + sentence).length > max) break;
    out += sentence;
  }
  if (out.trim().length >= 60) return out.trim();
  return truncate(clean, max);
}

/**
 * LinkedIn wraps outbound links in redirect URLs such as
 * https://www.linkedin.com/safety/go/?url=<encoded destination>&urlhash=...
 * Return the final http(s) destination when the wrapper can be unwrapped.
 * Returns '' for an unresolvable redirect wrapper, and the original value
 * (trimmed) for ordinary URLs.
 */
export function resolveLinkedInRedirectUrl(raw: string): string {
  let current = raw.trim();
  if (!current) return '';
  for (let pass = 0; pass < 3; pass += 1) {
    let url: URL;
    try {
      url = new URL(current, 'https://www.linkedin.com');
    } catch {
      return current;
    }
    if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return current;
    const isRedirect =
      /^\/safety\/go\/?$/i.test(url.pathname) ||
      /^\/redir\/redirect\/?$/i.test(url.pathname) ||
      /^\/checkpoint\/lite\/redirect/i.test(url.pathname);
    if (!isRedirect) return current;
    let next = (url.searchParams.get('url') ?? url.searchParams.get('u') ?? url.searchParams.get('redirect') ?? '').trim();
    // Defensive: handle a destination that was percent-encoded more than once.
    for (let i = 0; i < 2 && /^https?%3a/i.test(next); i += 1) {
      try {
        next = decodeURIComponent(next);
      } catch {
        break;
      }
    }
    if (!/^https?:\/\//i.test(next)) return '';
    current = next;
  }
  return current;
}

export function canonicalizeLinkedInUrl(raw: string): string {
  const resolved = resolveLinkedInRedirectUrl(raw);
  if (!resolved) return raw;
  try {
    const url = new URL(resolved, 'https://www.linkedin.com');
    if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return url.href;
    if (url.pathname.startsWith('/feed/update/')) {
      const match = url.pathname.match(/\/feed\/update\/(urn:li:[^/]+)/);
      if (match) return `https://www.linkedin.com/feed/update/${match[1]}/`;
    }
    return `${url.origin}${url.pathname}${url.pathname.endsWith('/') ? '' : '/'}`;
  } catch {
    return resolved;
  }
}

/**
 * Validate a source URL typed by the owner in the dashboard. Returns a
 * canonicalized http(s) URL, or '' when the value is empty or not a valid URL.
 * The owner supplies this value; the extension never guesses or constructs it.
 */
export function normalizeManualSourceUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return '';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
  return canonicalizeLinkedInUrl(url.href);
}

export function isLinkedInUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return /(^|\.)linkedin\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Fallback right-click save URL eligibility (`postvault-fix-v2` Step 2):
 * record the page address as source URL only on a LinkedIn `/posts/` or
 * `/feed/update/` page, stripping query/hash; return '' on all other pages.
 */
export function eligibleFallbackPageUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return '';
  }
  if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return '';
  if (!/^\/(?:posts|feed\/update)\//i.test(url.pathname)) return '';
  return canonicalizeLinkedInUrl(`${url.origin}${url.pathname}`);
}

export function linkedInActivityUrn(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const match = raw.match(/urn:li:(?:activity|share|ugcPost):\d+/);
  if (match) return match[0];
  // LinkedIn tracking/href attributes often URL-encode colons (urn%3Ali%3Aactivity%3A...).
  const encoded = raw.match(/urn%3Ali%3A(activity|share|ugcPost)%3A(\d+)/i);
  if (encoded) {
    const kind = encoded[1].toLowerCase() === 'ugcpost' ? 'ugcPost' : encoded[1].toLowerCase();
    return `urn:li:${kind}:${encoded[2]}`;
  }
  // Live LinkedIn permalinks look like /posts/<author>_<slug>-activity-<digits>-<suffix>/ (or -share- / -ugcPost-).
  const postUrl = raw.match(/-(activity|share|ugcPost)-(\d{6,})(?=[/?#-]|$)/i);
  if (!postUrl) return undefined;
  const kind = postUrl[1].toLowerCase() === 'ugcpost' ? 'ugcPost' : postUrl[1].toLowerCase();
  return `urn:li:${kind}:${postUrl[2]}`;
}

/** Canonical feed URL for a LinkedIn activity/share/ugcPost URN. */
export function linkedInPostUrlForUrn(urn: string | undefined | null): string {
  const canonicalUrn = linkedInActivityUrn(urn);
  return canonicalUrn ? `https://www.linkedin.com/feed/update/${canonicalUrn}/` : '';
}

/**
 * Best available source URL for a saved item: its stored URL, or the canonical
 * LinkedIn post URL derived from its post URN when older captures stored no URL.
 */
export function sourceUrlForItem(item: { url?: string; postUrn?: string }): string {
  const stored = (item.url ?? '').trim();
  if (stored) return stored;
  return linkedInPostUrlForUrn(item.postUrn);
}

export function sentenceCase(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function debounce<Args extends unknown[]>(fn: (...args: Args) => void, wait: number): (...args: Args) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: Args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/** Read a Blob as a base64 data URL. Works in browsers, extension workers and Node 18+. */
export async function readFileAsDataUrl(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < buffer.length; i += chunkSize) {
    const chunk = buffer.subarray(i, Math.min(i + chunkSize, buffer.length));
    let part = '';
    for (let j = 0; j < chunk.length; j += 1) part += String.fromCharCode(chunk[j]);
    binary += part;
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const binary = atob(body ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function greeting(now = Date.now()): string {
  const hour = new Date(now).getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
