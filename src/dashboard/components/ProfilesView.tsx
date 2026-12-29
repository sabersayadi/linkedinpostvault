import { useEffect, useMemo, useState } from 'react';
import { getProfileSnapshotPdf } from '../../lib/db';
import {
  buildProfilePdfFilename,
  diffProfileSnapshots,
  findMatchingPostsForProfile,
  groupProfileSnapshots,
  searchProfileGroups,
  type ProfileSnapshotGroup,
  type SectionDiff,
} from '../../lib/profile-snapshots';
import type { ProfileSnapshot, SavedItem } from '../../lib/types';
import { avatarGradient, formatBytes, formatDateTime, initials } from '../../lib/utils';
import { Icon } from '../../ui/Icon';

interface ProfilesViewProps {
  snapshots: ProfileSnapshot[];
  allItems: SavedItem[];
  highlightedSnapshotId: string | null;
  onClearHighlight: () => void;
  onDeleteSnapshot: (snapshot: ProfileSnapshot) => Promise<void>;
  onFilterPostsByAuthor: (authorName: string) => void;
  onToast: (message: string, kind?: 'info' | 'success' | 'error') => void;
}

function SectionDiffBlock({ title, diff }: { title: string; diff: SectionDiff }) {
  const total = diff.added.length + diff.removed.length + diff.changed.length;
  if (total === 0) return null;
  return (
    <div className="pv-diff-section">
      <div className="pv-diff-section-title">{title}</div>
      <ul className="pv-diff-list">
        {diff.added.map((entry, idx) => (
          <li key={`a-${idx}`} className="pv-diff-item is-added">
            <span className="pv-diff-tag">Added</span>
            <span>
              <strong>{entry.label}</strong>
              {entry.after ? ` — ${entry.after}` : ''}
            </span>
          </li>
        ))}
        {diff.changed.map((entry, idx) => (
          <li key={`c-${idx}`} className="pv-diff-item is-changed">
            <span className="pv-diff-tag">Changed</span>
            <span>
              <strong>{entry.label}</strong>: {entry.before} → {entry.after}
            </span>
          </li>
        ))}
        {diff.removed.map((entry, idx) => (
          <li key={`r-${idx}`} className="pv-diff-item is-removed">
            <span className="pv-diff-tag">Removed</span>
            <span>
              <strong>{entry.label}</strong>
              {entry.before ? ` — ${entry.before}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProfilesView({
  snapshots,
  allItems,
  highlightedSnapshotId,
  onClearHighlight,
  onDeleteSnapshot,
  onFilterPostsByAuthor,
  onToast,
}: ProfilesViewProps) {
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedDiffId, setExpandedDiffId] = useState<string | null>(null);

  const groups = useMemo(() => groupProfileSnapshots(snapshots), [snapshots]);
  const filteredGroups = useMemo(() => searchProfileGroups(groups, query), [groups, query]);

  useEffect(() => {
    if (!highlightedSnapshotId) return;
    const row = document.querySelector<HTMLElement>('.pv-snapshot-row.is-highlighted');
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [highlightedSnapshotId, filteredGroups]);

  const handleOpenPdf = async (snap: ProfileSnapshot) => {
    setBusyId(snap.id);
    try {
      const record = await getProfileSnapshotPdf(snap.id);
      if (!record?.blob || record.blob.size === 0) {
        onToast('Could not read the stored PDF for this snapshot.', 'error');
        return;
      }
      const url = URL.createObjectURL(record.blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      onToast(`Could not open PDF: ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadPdf = async (snap: ProfileSnapshot) => {
    setBusyId(snap.id);
    try {
      const record = await getProfileSnapshotPdf(snap.id);
      if (!record?.blob || record.blob.size === 0) {
        onToast('Could not read the stored PDF to download.', 'error');
        return;
      }
      const url = URL.createObjectURL(record.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildProfilePdfFilename(snap);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      onToast(`Could not download PDF: ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (snap: ProfileSnapshot) => {
    setBusyId(snap.id);
    try {
      await onDeleteSnapshot(snap);
      if (expandedDiffId === snap.id) setExpandedDiffId(null);
      if (highlightedSnapshotId === snap.id) onClearHighlight();
    } finally {
      setBusyId(null);
    }
  };

  const renderGroup = (group: ProfileSnapshotGroup) => {
    const latest = group.latest;
    const matchingPosts = findMatchingPostsForProfile(allItems, group);
    return (
      <section key={group.profileUrl} className="pv-profile-card" data-profile-url={group.profileUrl}>
        <header className="pv-profile-head">
          <span className="pv-profile-avatar" style={{ background: avatarGradient(latest.name) }} aria-hidden="true">
            {initials(latest.name)}
          </span>
          <div className="pv-profile-meta">
            <div className="pv-profile-title-row">
              <h2 className="pv-profile-name">{latest.name}</h2>
              <a
                href={group.profileUrl}
                target="_blank"
                rel="noreferrer"
                className="pv-profile-link"
                title="Open LinkedIn profile"
              >
                LinkedIn <Icon name="arrowUpRight" size={13} />
              </a>
            </div>
            {latest.headline && <p className="pv-profile-headline">{latest.headline}</p>}
            <div className="pv-profile-stats">
              <span>
                {group.snapshots.length} {group.snapshots.length === 1 ? 'snapshot' : 'snapshots'}
              </span>
              <span>·</span>
              {matchingPosts.length > 0 ? (
                <button
                  type="button"
                  className="pv-profile-posts-link"
                  onClick={() => onFilterPostsByAuthor(latest.name)}
                >
                  {matchingPosts.length} saved {matchingPosts.length === 1 ? 'post' : 'posts'}
                </button>
              ) : (
                <span className="pv-profile-posts-zero">0 saved posts</span>
              )}
            </div>
          </div>
        </header>

        <ol className="pv-snapshot-list">
          {group.snapshots.map((snap, index) => {
            const older = group.snapshots[index + 1];
            const diff = older ? diffProfileSnapshots(older, snap) : null;
            const isHighlighted = highlightedSnapshotId === snap.id;
            const showDiff = diff !== null && (expandedDiffId === snap.id || index === 0);

            return (
              <li
                key={snap.id}
                className={`pv-snapshot-row${isHighlighted ? ' is-highlighted' : ''}`}
                data-snapshot-id={snap.id}
              >
                <div className="pv-snapshot-main">
                  <div className="pv-snapshot-info">
                    <strong className="pv-snapshot-time">{formatDateTime(snap.capturedAt)}</strong>
                    <span className="pv-snapshot-meta">
                      {snap.pageCount} {snap.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(snap.pdfBytes)} ·{' '}
                      {snap.sections.experience.length} exp · {snap.sections.education.length} edu ·{' '}
                      {snap.sections.certifications.length} cert
                      {snap.lastCheckedAt ? ` · Checked ${formatDateTime(snap.lastCheckedAt)}` : ''}
                    </span>
                  </div>
                  <div className="pv-snapshot-actions">
                    <button
                      type="button"
                      className="btn btn-secondary sm"
                      onClick={() => void handleOpenPdf(snap)}
                      disabled={busyId === snap.id}
                    >
                      <Icon name="eye" size={14} /> Open PDF
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary sm"
                      onClick={() => void handleDownloadPdf(snap)}
                      disabled={busyId === snap.id}
                    >
                      <Icon name="download" size={14} /> Download
                    </button>
                    <button
                      type="button"
                      className="icon-btn sm"
                      onClick={() => void handleDelete(snap)}
                      disabled={busyId === snap.id}
                      aria-label={`Delete snapshot from ${formatDateTime(snap.capturedAt)}`}
                      title="Delete this snapshot"
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>

                {diff && (
                  <div className="pv-diff-box">
                    <button
                      type="button"
                      className="pv-diff-toggle"
                      onClick={() => setExpandedDiffId(showDiff ? null : snap.id)}
                    >
                      <span>
                        {diff.hasChanges
                          ? 'Changes since previous snapshot'
                          : 'No changes detected since previous snapshot'}
                      </span>
                      <Icon name={showDiff ? 'chevronDown' : 'chevronRight'} size={14} />
                    </button>
                    {showDiff && (
                      <div className="pv-diff-body">
                        {!diff.hasChanges ? (
                          <p className="pv-diff-empty">No changes detected</p>
                        ) : (
                          <>
                            <SectionDiffBlock title="Experience" diff={diff.experience} />
                            <SectionDiffBlock title="Education" diff={diff.education} />
                            <SectionDiffBlock title="Licenses & Certifications" diff={diff.certifications} />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    );
  };

  return (
    <div className="pv-profiles-view">
      <div className="view-header">
        <div>
          <h1 className="serif view-title">Profiles</h1>
          <p className="view-sub">
            Timestamped LinkedIn profile PDF snapshots stored locally in this browser.
          </p>
        </div>
        <div className="pv-profiles-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search profiles by name or headline…"
            aria-label="Search saved profiles"
          />
          {query && (
            <button type="button" className="icon-btn sm" onClick={() => setQuery('')} aria-label="Clear search">
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      </div>

      {snapshots.length === 0 ? (
        <div className="pv-profiles-empty">
          <div className="pv-profiles-empty-icon">
            <Icon name="user" size={24} />
          </div>
          <h2>No profile snapshots saved yet</h2>
          <p>
            Open any personal LinkedIn <code>/in/</code> profile and click <strong>Save Profile Snapshot</strong> in
            the bottom-right corner to capture a multi-page A4 PDF and track changes over time.
          </p>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="pv-profiles-empty">
          <h2>No matching profiles</h2>
          <p>No saved profile snapshots match “{query}”.</p>
        </div>
      ) : (
        <div className="pv-profiles-grid">{filteredGroups.map(renderGroup)}</div>
      )}
    </div>
  );
}
