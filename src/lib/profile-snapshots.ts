/**
 * Pure helpers for Story 3 (Browse profile snapshots and see what changed)
 * and REQ-22 (Side-panel recent profile saves).
 *
 * Covers:
 *   - REQ-13: Grouping snapshots by canonical profile URL newest-first
 *   - REQ-15: Dynamic structured diff between consecutive snapshots
 *   - REQ-17: Searching profiles by name or headline across any snapshot
 *   - REQ-20: Filesystem-safe non-colliding PDF download filenames
 *   - REQ-21: Matching locally saved posts for a profile
 *   - REQ-22: Merging saved posts & profile snapshots for Recent saves
 */

import { canonicalizeProfileUrl } from './profile-parser';
import type {
  ProfileCertificationEntry,
  ProfileEducationEntry,
  ProfileExperienceEntry,
  ProfileSnapshot,
  SavedItem,
} from './types';

export interface ProfileSnapshotGroup {
  profileUrl: string;
  latest: ProfileSnapshot;
  snapshots: ProfileSnapshot[];
}

export interface DiffChangeItem {
  label: string;
  before?: string;
  after?: string;
}

export interface SectionDiff {
  added: DiffChangeItem[];
  removed: DiffChangeItem[];
  changed: DiffChangeItem[];
}

export interface ProfileSnapshotDiff {
  hasChanges: boolean;
  experience: SectionDiff;
  education: SectionDiff;
  certifications: SectionDiff;
}

export type RecentSaveEntry =
  | { kind: 'post'; id: string; timestamp: number; item: SavedItem }
  | { kind: 'profile'; id: string; timestamp: number; snapshot: ProfileSnapshot };

function normKeyPart(value: string | undefined): string {
  return (value ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Group snapshots by canonical profile URL, ordering snapshots newest-first per group and groups newest-first. */
export function groupProfileSnapshots(snapshots: readonly ProfileSnapshot[]): ProfileSnapshotGroup[] {
  const byUrl = new Map<string, ProfileSnapshot[]>();
  for (const snap of snapshots) {
    const key = canonicalizeProfileUrl(snap.profileUrl) ?? snap.profileUrl;
    const list = byUrl.get(key) ?? [];
    list.push(snap);
    byUrl.set(key, list);
  }
  const groups: ProfileSnapshotGroup[] = [];
  for (const [profileUrl, list] of byUrl.entries()) {
    const sorted = [...list].sort((a, b) => b.capturedAt - a.capturedAt || b.id.localeCompare(a.id));
    groups.push({
      profileUrl,
      latest: sorted[0],
      snapshots: sorted,
    });
  }
  return groups.sort((a, b) => b.latest.capturedAt - a.latest.capturedAt);
}

/** Filter profile groups by query matching name or headline across ANY snapshot in the group (REQ-17). */
export function searchProfileGroups(groups: readonly ProfileSnapshotGroup[], rawQuery: string): ProfileSnapshotGroup[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...groups];
  const terms = q.split(/\s+/).filter(Boolean);
  return groups.filter((group) =>
    group.snapshots.some((snap) => {
      const haystack = `${snap.name} ${snap.headline ?? ''} ${snap.profileUrl}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    }),
  );
}

function expKey(e: ProfileExperienceEntry): string {
  return `${normKeyPart(e.company)}::${normKeyPart(e.title)}`;
}

function expLabel(e: ProfileExperienceEntry): string {
  return e.company ? `${e.title} at ${e.company}` : e.title;
}

function expSummary(e: ProfileExperienceEntry): string {
  return [e.dateRange, e.location, e.description].filter(Boolean).join(' · ');
}

function eduKey(e: ProfileEducationEntry): string {
  return `${normKeyPart(e.school)}::${normKeyPart(e.degree)}`;
}

function eduLabel(e: ProfileEducationEntry): string {
  return e.degree ? `${e.school} — ${e.degree}` : e.school;
}

function eduSummary(e: ProfileEducationEntry): string {
  return [e.field, e.dates].filter(Boolean).join(' · ');
}

function certKey(e: ProfileCertificationEntry): string {
  return `${normKeyPart(e.name)}::${normKeyPart(e.issuer)}`;
}

function certLabel(e: ProfileCertificationEntry): string {
  return e.issuer ? `${e.name} (${e.issuer})` : e.name;
}

function certSummary(e: ProfileCertificationEntry): string {
  return [e.dates, e.credentialId ? `ID ${e.credentialId}` : undefined].filter(Boolean).join(' · ');
}

function diffEntries<T>(
  olderList: readonly T[],
  newerList: readonly T[],
  keyFn: (item: T) => string,
  labelFn: (item: T) => string,
  summaryFn: (item: T) => string,
): SectionDiff {
  const oldMap = new Map<string, T>();
  const newMap = new Map<string, T>();
  const oldCounts = new Map<string, number>();
  const newCounts = new Map<string, number>();

  for (const item of olderList) {
    const base = keyFn(item);
    const n = (oldCounts.get(base) ?? 0) + 1;
    oldCounts.set(base, n);
    oldMap.set(n === 1 ? base : `${base}#${n}`, item);
  }
  for (const item of newerList) {
    const base = keyFn(item);
    const n = (newCounts.get(base) ?? 0) + 1;
    newCounts.set(base, n);
    newMap.set(n === 1 ? base : `${base}#${n}`, item);
  }

  const added: DiffChangeItem[] = [];
  const removed: DiffChangeItem[] = [];
  const changed: DiffChangeItem[] = [];

  for (const [k, nextItem] of newMap.entries()) {
    const prevItem = oldMap.get(k);
    if (!prevItem) {
      const detail = summaryFn(nextItem);
      added.push({ label: labelFn(nextItem), ...(detail ? { after: detail } : {}) });
    } else {
      const before = summaryFn(prevItem);
      const after = summaryFn(nextItem);
      if (normKeyPart(before) !== normKeyPart(after)) {
        changed.push({ label: labelFn(nextItem), before: before || '—', after: after || '—' });
      }
    }
  }

  for (const [k, prevItem] of oldMap.entries()) {
    if (!newMap.has(k)) {
      const detail = summaryFn(prevItem);
      removed.push({ label: labelFn(prevItem), ...(detail ? { before: detail } : {}) });
    }
  }

  return { added, removed, changed };
}

/** Dynamically compare two consecutive snapshots (older -> newer) across Experience, Education, and Certifications (REQ-15). */
export function diffProfileSnapshots(older: ProfileSnapshot, newer: ProfileSnapshot): ProfileSnapshotDiff {
  const experience = diffEntries(
    older.sections?.experience ?? [],
    newer.sections?.experience ?? [],
    expKey,
    expLabel,
    expSummary,
  );
  const education = diffEntries(
    older.sections?.education ?? [],
    newer.sections?.education ?? [],
    eduKey,
    eduLabel,
    eduSummary,
  );
  const certifications = diffEntries(
    older.sections?.certifications ?? [],
    newer.sections?.certifications ?? [],
    certKey,
    certLabel,
    certSummary,
  );

  const count = (s: SectionDiff) => s.added.length + s.removed.length + s.changed.length;
  const hasChanges = count(experience) + count(education) + count(certifications) > 0;
  return { hasChanges, experience, education, certifications };
}

function extractProfileSlug(profileUrl: string): string {
  const canonical = canonicalizeProfileUrl(profileUrl);
  if (!canonical) return 'linkedin-profile';
  const match = canonical.match(/\/in\/([^/]+)\/?$/i);
  if (!match) return 'linkedin-profile';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function sanitizeFilenameBase(value: string): string {
  return value
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

/** Format timestamp as local `YYYY-MM-DD-HHmmss` so same-day snapshots never collide (REQ-20). */
export function formatSnapshotTimestamp(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** Build a filesystem-safe PDF download filename (REQ-20). */
export function buildProfilePdfFilename(snapshot: Pick<ProfileSnapshot, 'name' | 'profileUrl' | 'capturedAt'>): string {
  const fromName = sanitizeFilenameBase(snapshot.name || '');
  const base = fromName || sanitizeFilenameBase(extractProfileSlug(snapshot.profileUrl)) || 'linkedin-profile';
  return `${base}-${formatSnapshotTimestamp(snapshot.capturedAt)}.pdf`;
}

/** Match locally saved posts authored by this profile (canonical profile URL first, then normalized exact name, REQ-21). */
export function findMatchingPostsForProfile(
  items: readonly SavedItem[],
  profile: Pick<ProfileSnapshotGroup, 'profileUrl' | 'snapshots'>,
): SavedItem[] {
  const targetUrl = canonicalizeProfileUrl(profile.profileUrl);
  const knownNames = new Set(profile.snapshots.map((s) => normKeyPart(s.name)).filter(Boolean));

  return items.filter((item) => {
    const authorUrl = canonicalizeProfileUrl(item.author?.profileUrl);
    if (targetUrl && authorUrl) {
      return authorUrl === targetUrl;
    }
    const authorName = normKeyPart(item.author?.name);
    return Boolean(authorName && knownNames.has(authorName));
  });
}

/** Match the saved profile group for a saved post using the same rules as REQ-21 (REQ-23). */
export function findMatchingProfileForPost(
  item: Pick<SavedItem, 'author'>,
  groups: readonly ProfileSnapshotGroup[],
): ProfileSnapshotGroup | null {
  const authorUrl = canonicalizeProfileUrl(item.author?.profileUrl);
  if (authorUrl) {
    return groups.find((group) => canonicalizeProfileUrl(group.profileUrl) === authorUrl) ?? null;
  }
  const authorName = normKeyPart(item.author?.name);
  if (!authorName) return null;
  return (
    groups.find((group) => group.snapshots.some((snap) => normKeyPart(snap.name) === authorName)) ?? null
  );
}

/** Merge saved posts and profile snapshots newest-first for the side panel's Recent saves list (REQ-22). */
export function selectRecentSaves(
  items: readonly SavedItem[],
  snapshots: readonly ProfileSnapshot[],
  limit = 10,
): RecentSaveEntry[] {
  const combined: RecentSaveEntry[] = [
    ...items.map((item): RecentSaveEntry => ({ kind: 'post', id: item.id, timestamp: item.savedAt, item })),
    ...snapshots.map((snapshot): RecentSaveEntry => ({ kind: 'profile', id: snapshot.id, timestamp: snapshot.capturedAt, snapshot })),
  ];
  return combined.sort((a, b) => b.timestamp - a.timestamp).slice(0, Math.max(0, limit));
}
