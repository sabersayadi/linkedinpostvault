import { describe, expect, it } from 'vitest';
import {
  buildProfilePdfFilename,
  diffProfileSnapshots,
  findMatchingPostsForProfile,
  findMatchingProfileForPost,
  groupProfileSnapshots,
  searchProfileGroups,
  selectRecentSaves,
} from '../../src/lib/profile-snapshots';
import type { ProfileSnapshot, SavedItem } from '../../src/lib/types';

function makeSnapshot(id: string, overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    id,
    profileUrl: 'https://www.linkedin.com/in/judynam/',
    name: 'Judy Nam',
    headline: 'VP of Marketing, Small Business @ LinkedIn',
    capturedAt: 1735400000000,
    pageCount: 6,
    pdfBytes: 120000,
    sections: {
      experience: [
        { company: 'LinkedIn', title: 'VP of Marketing', dateRange: 'May 2025 - Present' },
        { company: 'Indeed.com', title: 'VP, SMB Marketing', dateRange: 'Jul 2021 - Feb 2023', location: 'San Francisco' },
      ],
      education: [{ school: 'UCLA', degree: 'B.S.', field: 'Biology' }],
      certifications: [],
    },
    ...overrides,
  };
}

function makePost(id: string, overrides: Partial<SavedItem> = {}): SavedItem {
  return {
    id,
    kind: 'post',
    source: 'linkedin',
    url: `https://www.linkedin.com/posts/${id}`,
    author: { name: 'Judy Nam', profileUrl: 'https://www.linkedin.com/in/JudyNam/?trk=feed' },
    text: 'Great marketing insights',
    savedAt: 1735400005000,
    createdAt: 1735400005000,
    updatedAt: 1735400005000,
    note: '',
    comment: '',
    manualTags: [],
    autoTags: [],
    aiTags: [],
    dismissedTags: [],
    hasScreenshot: false,
    ocr: { status: 'skipped', text: '' },
    ai: { status: 'disabled' },
    ...overrides,
  };
}

describe('groupProfileSnapshots & searchProfileGroups', () => {
  it('groups snapshots by canonical profileUrl newest-first (REQ-13)', () => {
    const s1 = makeSnapshot('s1', { capturedAt: 1000, profileUrl: 'https://www.linkedin.com/in/JudyNam/' });
    const s2 = makeSnapshot('s2', { capturedAt: 3000, profileUrl: 'https://www.linkedin.com/in/judynam/?trk=1' });
    const s3 = makeSnapshot('s3', { capturedAt: 2000, profileUrl: 'https://www.linkedin.com/in/sabers/', name: 'Sami Sayadi' });

    const groups = groupProfileSnapshots([s1, s3, s2]);
    expect(groups.map((g) => g.profileUrl)).toEqual([
      'https://www.linkedin.com/in/judynam/',
      'https://www.linkedin.com/in/sabers/',
    ]);
    expect(groups[0].snapshots.map((s) => s.id)).toEqual(['s2', 's1']);
  });

  it('searches across current and historical profile names and headlines (REQ-17)', () => {
    const older = makeSnapshot('s1', { capturedAt: 1000, headline: 'SVP Marketing at Laetro' });
    const newer = makeSnapshot('s2', { capturedAt: 2000, headline: 'VP of Marketing @ LinkedIn' });
    const other = makeSnapshot('s3', { capturedAt: 1500, profileUrl: 'https://www.linkedin.com/in/sabers/', name: 'Sami Sayadi', headline: 'Staff Engineer' });

    const groups = groupProfileSnapshots([older, newer, other]);
    expect(searchProfileGroups(groups, 'Laetro').map((g) => g.profileUrl)).toEqual(['https://www.linkedin.com/in/judynam/']);
    expect(searchProfileGroups(groups, 'Staff Engineer').map((g) => g.profileUrl)).toEqual(['https://www.linkedin.com/in/sabers/']);
    expect(searchProfileGroups(groups, 'Nonexistent')).toEqual([]);
  });
});

describe('diffProfileSnapshots', () => {
  it('reports added, removed, and changed entries across sections (REQ-15)', () => {
    const older = makeSnapshot('old', {
      sections: {
        experience: [
          { company: 'Indeed.com', title: 'VP, SMB Marketing', dateRange: 'Jul 2021 - Feb 2023', location: 'San Francisco' },
          { company: 'Laetro', title: 'SVP Marketing', dateRange: 'Nov 2023 - Present' },
        ],
        education: [{ school: 'UCLA', degree: 'B.S.', field: 'Biology' }],
        certifications: [{ name: 'Old Cert', issuer: 'Org A', dates: '2022' }],
      },
    });
    const newer = makeSnapshot('new', {
      sections: {
        experience: [
          { company: 'LinkedIn', title: 'VP of Marketing', dateRange: 'May 2025 - Present' },
          { company: 'Laetro', title: 'SVP Marketing', dateRange: 'Nov 2023 - May 2025' },
        ],
        education: [{ school: 'UCLA', degree: 'B.S.', field: 'Biology', dates: '2000 - 2004' }],
        certifications: [{ name: 'New Cert', issuer: 'Org B', dates: '2025', credentialId: 'C-9' }],
      },
    });

    const diff = diffProfileSnapshots(older, newer);
    expect(diff.hasChanges).toBe(true);
    expect(diff.experience.added.map((x) => x.label)).toEqual(['VP of Marketing at LinkedIn']);
    expect(diff.experience.removed.map((x) => x.label)).toEqual(['VP, SMB Marketing at Indeed.com']);
    expect(diff.experience.changed.map((x) => x.label)).toEqual(['SVP Marketing at Laetro']);
    expect(diff.education.changed.map((x) => x.label)).toEqual(['UCLA — B.S.']);
    expect(diff.certifications.added.map((x) => x.label)).toEqual(['New Cert (Org B)']);
    expect(diff.certifications.removed.map((x) => x.label)).toEqual(['Old Cert (Org A)']);
  });

  it('reports hasChanges: false when consecutive snapshots are identical (REQ-15)', () => {
    const s1 = makeSnapshot('a');
    const s2 = makeSnapshot('b');
    expect(diffProfileSnapshots(s1, s2).hasChanges).toBe(false);
  });
});

describe('buildProfilePdfFilename', () => {
  it('sanitizes punctuation, falls back to slug when name is empty, and avoids same-day collisions (REQ-20)', () => {
    const t1 = new Date(2026, 11, 29, 9, 5, 12).getTime();
    const t2 = new Date(2026, 11, 29, 9, 5, 45).getTime();
    const f1 = buildProfilePdfFilename({ name: 'Judy / Nam: VP | LinkedIn', profileUrl: 'https://www.linkedin.com/in/judynam/', capturedAt: t1 });
    const f2 = buildProfilePdfFilename({ name: 'Judy / Nam: VP | LinkedIn', profileUrl: 'https://www.linkedin.com/in/judynam/', capturedAt: t2 });
    const fEmpty = buildProfilePdfFilename({ name: '   ', profileUrl: 'https://www.linkedin.com/in/judynam/', capturedAt: t1 });

    expect(f1).toBe('Judy-Nam-VP-LinkedIn-2026-12-29-090512.pdf');
    expect(f2).toBe('Judy-Nam-VP-LinkedIn-2026-12-29-090545.pdf');
    expect(f1).not.toBe(f2);
    expect(fEmpty).toBe('judynam-2026-12-29-090512.pdf');
  });
});

describe('findMatchingPostsForProfile & selectRecentSaves', () => {
  it('matches posts by canonical author profileUrl or normalized exact author name (REQ-21)', () => {
    const group = groupProfileSnapshots([makeSnapshot('s1')])[0];
    const pByUrl = makePost('p1', { author: { name: 'J. Nam', profileUrl: 'https://www.linkedin.com/in/JudyNam/' } });
    const pByName = makePost('p2', { author: { name: '  judy   nam  ' } });
    const pOther = makePost('p3', { author: { name: 'Someone Else', profileUrl: 'https://www.linkedin.com/in/other/' } });

    const matched = findMatchingPostsForProfile([pByUrl, pByName, pOther], group);
    expect(matched.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('matches a saved post back to its saved profile group by canonical URL or exact name, and returns null when unmatched (REQ-23)', () => {
    const group = groupProfileSnapshots([makeSnapshot('s1')])[0];
    const pByUrl = makePost('p1', { author: { name: 'J. Nam', profileUrl: 'https://www.linkedin.com/in/JudyNam/' } });
    const pByName = makePost('p2', { author: { name: '  judy   nam  ' } });
    const pWrongUrlSameName = makePost('p3', {
      author: { name: 'Judy Nam', profileUrl: 'https://www.linkedin.com/in/someone-else/' },
    });
    const pOther = makePost('p4', { author: { name: 'Someone Else', profileUrl: 'https://www.linkedin.com/in/other/' } });

    expect(findMatchingProfileForPost(pByUrl, [group])).toBe(group);
    expect(findMatchingProfileForPost(pByName, [group])).toBe(group);
    expect(findMatchingProfileForPost(pWrongUrlSameName, [group])).toBeNull();
    expect(findMatchingProfileForPost(pOther, [group])).toBeNull();
  });

  it('merges posts and profile snapshots newest-first for side-panel Recent saves (REQ-22)', () => {
    const post = makePost('p1', { savedAt: 2000 });
    const snap = makeSnapshot('s1', { capturedAt: 3000 });
    const olderPost = makePost('p2', { savedAt: 1000 });

    const recent = selectRecentSaves([post, olderPost], [snap], 10);
    expect(recent.map((r) => `${r.kind}:${r.id}`)).toEqual(['profile:s1', 'post:p1', 'post:p2']);
  });
});
