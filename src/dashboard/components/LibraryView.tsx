import { memo, useEffect, useRef, useState, type RefObject } from 'react';
import { countryToFlag } from '../../lib/country';
import { extractPostDeadline } from '../../lib/deadlines';
import { Icon } from '../../ui/Icon';
import { splitHighlight, type LibraryFilter, type LibrarySort, type SearchHit } from '../../lib/search';
import { findMatchingProfileForPost, type ProfileSnapshotGroup } from '../../lib/profile-snapshots';
import { tagEntries } from '../../lib/tags';
import type { SavedCategory, SavedItem } from '../../lib/types';
import { formatDateTime, formatDueDate, formatRelativeTime, sourceUrlForItem, truncate } from '../../lib/utils';
import { useScreenshotUrl } from '../useScreenshot';
import { TagPill } from './TagPill';
import { AuthorAvatar } from './AuthorAvatar';

const SUGGESTIONS: Array<{ token: string; label: string }> = [
  { token: 'is:task', label: 'has a task' },
  { token: 'has:screenshot', label: 'has a screenshot' },
  { token: 'has:note', label: 'has a note' },
  { token: 'is:reminder', label: 'has a reminder' },
  { token: 'tag:pricing', label: 'tagged pricing' },
  { token: 'from:Maya', label: 'from Maya' },
];

const FILTERS: Array<{ value: LibraryFilter; label: string; icon: 'layers' | 'checkSquare' | 'bell' | 'camera' }> = [
  { value: 'all', label: 'All', icon: 'layers' },
  { value: 'task', label: 'With tasks', icon: 'checkSquare' },
  { value: 'reminder', label: 'With reminders', icon: 'bell' },
  { value: 'screenshot', label: 'Screenshots', icon: 'camera' },
];

export interface LibraryViewProps {
  allItems: SavedItem[];
  hits: SearchHit[];
  category?: SavedCategory;
  loading: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  filter: LibraryFilter;
  onFilterChange: (value: LibraryFilter) => void;
  sort: LibrarySort;
  onSortChange: (value: LibrarySort) => void;
  activeTag: string | null;
  onClearTag: () => void;
  highlightTerms: string[];
  searchRef: RefObject<HTMLInputElement | null>;
  onOpenItem: (id: string) => void;
  onToggleTask: (item: SavedItem) => void;
  onDeleteItem: (item: SavedItem) => void;
  onOpenTag: (tag: string) => void;
  onClearSearch: () => void;
  onOpenLinkedIn: () => void;
  profileGroups: ProfileSnapshotGroup[];
  onOpenProfile: (snapshotId: string) => void;
}

const CARDS_PER_PAGE = 36;

export function LibraryView(props: LibraryViewProps) {
  const { allItems, hits, category, loading, query, filter, sort, activeTag, highlightTerms } = props;
  const filtering = query.trim().length > 0 || filter !== 'all' || Boolean(activeTag);
  const [visibleCount, setVisibleCount] = useState(CARDS_PER_PAGE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(CARDS_PER_PAGE);
  }, [query, filter, sort, activeTag, category]);

  const visibleHits = hits.slice(0, visibleCount);
  const remainingCount = Math.max(0, hits.length - visibleHits.length);

  useEffect(() => {
    if (remainingCount <= 0) return undefined;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(hits.length, prev + CARDS_PER_PAGE));
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [remainingCount, hits.length]);

  const counts = {
    all: allItems.length,
    task: allItems.filter((item) => item.task?.title).length,
    reminder: allItems.filter((item) => item.reminderAt).length,
    screenshot: allItems.filter((item) => item.hasScreenshot).length,
  };

  const appendToken = (token: string) => {
    const trimmed = query.trim();
    if (trimmed.toLowerCase().split(/\s+/).includes(token.toLowerCase())) {
      props.searchRef.current?.focus();
      return;
    }
    props.onQueryChange(trimmed ? `${trimmed} ${token}` : `${token} `);
    props.searchRef.current?.focus();
  };

  return (
    <div className="view library-view">
      <header className="view-head">
        <div>
          <p className="eyebrow">{category ?? 'Library'}</p>
          <h1 className="serif view-title">{category ? `${category} posts.` : 'Everything worth keeping.'}</h1>
          <p className="view-sub">
            {category
              ? `${allItems.length === 1 ? '1 post' : `${allItems.length} posts`} in this category — open any card to review its saved record.`
              : `${allItems.length === 1 ? '1 saved item' : `${allItems.length} saved items`} — search posts, notes, tags and the text inside screenshots.`}
          </p>
        </div>
        <button type="button" className="btn btn-secondary view-head-action" onClick={props.onOpenLinkedIn}>
          <Icon name="linkedin" size={15} /> Open LinkedIn
        </button>
      </header>

      <div className="search-block">
        <div className="search-box">
          <Icon name="search" size={19} className="search-icon" />
          <input
            ref={props.searchRef}
            type="search"
            className="search-input"
            placeholder="Search posts, notes, screenshot text, tags…"
            value={query}
            onChange={(event) => props.onQueryChange(event.target.value)}
            aria-label="Search your library"
            spellCheck={false}
            autoComplete="off"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => props.onQueryChange('')} aria-label="Clear search">
              <Icon name="x" size={15} />
            </button>
          )}
          <span className="search-kbd" aria-hidden="true">
            <span className="kbd">/</span>
          </span>
        </div>
        <div className="search-suggest">
          <span className="search-suggest-label">Try</span>
          {SUGGESTIONS.map((suggestion) => (
            <button key={suggestion.token} type="button" className="search-token" onClick={() => appendToken(suggestion.token)} title={`Filter: ${suggestion.label}`}>
              {suggestion.token}
            </button>
          ))}
        </div>
      </div>

      <div className="toolbar">
        <div className="toolbar-chips" role="group" aria-label="Filter saved items">
          {FILTERS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              className={`chip${filter === entry.value ? ' active' : ''}`}
              onClick={() => props.onFilterChange(entry.value)}
            >
              <Icon name={entry.icon} size={14} />
              {entry.label}
              <span className="count">{counts[entry.value]}</span>
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <label className="sort-label" htmlFor="library-sort">
            Sort
          </label>
          <select id="library-sort" className="select sort-select" value={sort} onChange={(event) => props.onSortChange(event.target.value as LibrarySort)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="relevance">Best match</option>
            <option value="reminder">Reminder time</option>
          </select>
        </div>
      </div>

      {(activeTag || hits.length > 0) && (
        <div className="result-row">
          <span className="result-count">
            {filtering ? (
              <>
                Showing <strong>{hits.length}</strong> of {allItems.length}
              </>
            ) : (
              <>
                <strong>{hits.length}</strong> {hits.length === 1 ? 'item' : 'items'}
              </>
            )}
          </span>
          {activeTag && (
            <button type="button" className="active-tag" onClick={props.onClearTag} title="Remove tag filter">
              <Icon name="tag" size={12} /> {activeTag} <Icon name="x" size={12} />
            </button>
          )}
        </div>
      )}

      {loading && allItems.length === 0 ? (
        <div className="card-grid">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="card card-skeleton">
              <div className="skeleton" style={{ height: 150 }} />
              <div className="card-skeleton-body">
                <div className="skeleton" style={{ width: '48%', height: 12, borderRadius: 5 }} />
                <div className="skeleton" style={{ width: '92%', height: 11, borderRadius: 5, marginTop: 14 }} />
                <div className="skeleton" style={{ width: '76%', height: 11, borderRadius: 5, marginTop: 8 }} />
              </div>
            </div>
          ))}
        </div>
      ) : hits.length === 0 ? (
        <div className="no-results">
          <div className="no-results-icon">
            <Icon name="search" size={24} />
          </div>
          <h2 className="serif no-results-title">Nothing matches that yet.</h2>
          <p className="no-results-sub">
            {query.trim()
              ? `No saved item mentions every part of “${truncate(query, 60)}”. Try fewer words, or clear a filter.`
              : 'No saved item matches the current filters.'}
          </p>
          <button type="button" className="btn btn-secondary" onClick={props.onClearSearch}>
            <Icon name="refresh" size={14} /> Clear search & filters
          </button>
        </div>
      ) : (
        <>
          <div className="card-grid">
            {visibleHits.map((hit) => (
              <ItemCard
                key={hit.item.id}
                item={hit.item}
                terms={highlightTerms}
                onOpen={() => props.onOpenItem(hit.item.id)}
                onToggleTask={() => props.onToggleTask(hit.item)}
                onDelete={() => props.onDeleteItem(hit.item)}
                onOpenTag={props.onOpenTag}
                profileGroups={props.profileGroups}
                onOpenProfile={props.onOpenProfile}
              />
            ))}
          </div>
          {remainingCount > 0 && (
            <div ref={loadMoreRef} style={{ display: 'flex', justifyContent: 'center', padding: '20px 0 8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setVisibleCount((prev) => Math.min(hits.length, prev + CARDS_PER_PAGE))}
              >
                Load more ({remainingCount} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

interface ItemCardProps {
  item: SavedItem;
  terms: string[];
  onOpen: () => void;
  onToggleTask: () => void;
  onDelete: () => void;
  onOpenTag: (tag: string) => void;
  profileGroups: ProfileSnapshotGroup[];
  onOpenProfile: (snapshotId: string) => void;
}

export function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>;
  const parts = splitHighlight(text, terms);
  return (
    <>
      {parts.map((part, index) => (part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>))}
    </>
  );
}

const ItemCard = memo(function ItemCard({ item, terms, onOpen, onToggleTask, onDelete, onOpenTag, profileGroups, onOpenProfile }: ItemCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const [nearViewport, setNearViewport] = useState(typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (nearViewport) return undefined;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [nearViewport]);

  const shot = useScreenshotUrl(item.id, item.hasScreenshot && nearViewport);
  const shotUrl = shot.url;
  const shotMissing = shot.status === 'missing';
  const itemUrl = sourceUrlForItem(item);
  const deadline = extractPostDeadline(item.text);
  const authorFlag = countryToFlag(item.author.country);
  const profileGroup = findMatchingProfileForPost(item, profileGroups);
  const entries = tagEntries(item);
  const visibleTags = entries.slice(0, 4);
  const hiddenTags = entries.length - visibleTags.length;
  const excerpt = item.kind === 'post' ? item.text : item.pageTitle || item.text;
  const task = item.task;
  const due = task?.dueAt ? formatDueDate(task.dueAt) : null;
  const overdue = Boolean(task && !task.done && task.dueAt && task.dueAt < Date.now());
  const reminderActive = Boolean(item.reminderAt && !item.reminderNotifiedAt);
  const reminderOverdue = Boolean(reminderActive && (item.reminderAt ?? 0) <= Date.now());
  const processing = item.hasScreenshot && !shotMissing && (item.ocr.status === 'pending' || item.ocr.status === 'processing');

  return (
    <article ref={cardRef} className={`card${item.hasScreenshot ? ' has-shot' : ''}`}>
      {itemUrl && (
        <div
          className="card-top-shortcut"
          style={{ display: 'flex', justifyContent: 'flex-end', padding: '8px 12px 6px' }}
        >
          <a
            className="btn btn-secondary btn-sm card-original"
            href={itemUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open original post on LinkedIn"
          >
            <Icon name="external" size={13} /> Open original post
          </a>
        </div>
      )}
      {item.hasScreenshot ? (
        <button type="button" className="card-shot" onClick={onOpen} aria-label={`Open ${item.author.name}’s saved post`}>
          {shotUrl ? (
            <>
              {/* Blurred fill keeps short/wide and tall screenshots looking intentional. */}
              <img className="card-shot-backdrop" src={shotUrl} alt="" aria-hidden="true" loading="lazy" />
              <img className="card-shot-image" src={shotUrl} alt="" loading="lazy" />
            </>
          ) : shotMissing ? (
            <span className="card-shot-placeholder card-shot-missing" role="img" aria-label="Screenshot unavailable">
              <Icon name="image" size={22} />
              <span>Screenshot unavailable</span>
            </span>
          ) : (
            <span className="card-shot-placeholder skeleton" aria-hidden="true" />
          )}
          <span className="card-shot-top">
            <span className="card-shot-pill">
              <Icon name="camera" size={11} /> Screenshot
            </span>
            {processing ? (
              <span className="card-shot-pill card-shot-pill--busy">
                <span className="spinner" /> Reading text
              </span>
            ) : item.ocr.status === 'done' && item.ocr.text.trim() ? (
              <span className="card-shot-pill card-shot-pill--ok">
                <Icon name="eye" size={11} /> Text indexed
              </span>
            ) : item.ocr.status === 'error' ? (
              <span className="card-shot-pill card-shot-pill--warn">
                <Icon name="alert" size={11} /> OCR failed
              </span>
            ) : null}
          </span>
        </button>
      ) : (
        <div className="card-linkstrip">
          <span>
            <Icon name={item.kind === 'article' ? 'note' : 'link'} size={13} /> {item.kind === 'article' ? 'Article' : 'Link'}
          </span>
          {itemUrl ? (
            <a className="card-linkstrip-url card-linkstrip-anchor" href={itemUrl} target="_blank" rel="noreferrer" title="Open original post on LinkedIn">
              {hostLabel(itemUrl)} <Icon name="external" size={12} />
            </a>
          ) : (
            <span className="card-linkstrip-url">Source URL unavailable</span>
          )}
        </div>
      )}

      <div className="card-body">
        {deadline && (
          <div
            className="card-deadline-badge"
            title={deadline.rawMatch}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              marginBottom: 8,
              padding: '3px 8px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background: 'rgba(217, 119, 6, 0.14)',
              color: '#b45309',
              border: '1px solid rgba(217, 119, 6, 0.35)',
            }}
          >
            <Icon name="clock" size={12} /> Deadline: {deadline.label}
          </div>
        )}
        <div className="card-author">
          <AuthorAvatar author={item.author} size={36} />
          <div className="card-author-who">
            <strong>
              {item.author.name}
              {authorFlag && (
                <span className="author-country-flag" title={item.author.country} style={{ marginLeft: 6 }}>
                  {authorFlag}
                </span>
              )}
            </strong>
            <span>{item.author.headline || 'LinkedIn'}</span>
            {profileGroup && (
              <button
                type="button"
                className="card-profile-link"
                onClick={() => onOpenProfile(profileGroup.latest.id)}
                title={`Open saved profile for ${item.author.name}`}
              >
                <Icon name="user" size={12} /> View saved profile
              </button>
            )}
          </div>
        </div>

        <button type="button" className="card-excerpt" onClick={onOpen}>
          {excerpt ? <Highlighted text={excerpt} terms={terms} /> : <em>No text captured for this item.</em>}
        </button>

        {item.note.trim() && (
          <div className="card-note">
            <Icon name="note" size={13} />
            <p>
              <Highlighted text={truncate(item.note, 170)} terms={terms} />
            </p>
          </div>
        )}
        {!item.note.trim() && item.comment.trim() && (
          <div className="card-note card-note--comment">
            <Icon name="comment" size={13} />
            <p>
              <Highlighted text={truncate(item.comment, 170)} terms={terms} />
            </p>
          </div>
        )}

        {visibleTags.length > 0 && (
          <div className="card-tags">
            {visibleTags.map((entry) => (
              <TagPill key={entry.label.toLowerCase()} entry={entry} onClick={() => onOpenTag(entry.label)} />
            ))}
            {hiddenTags > 0 && <span className="tag tag-auto tag-more">+{hiddenTags}</span>}
          </div>
        )}

        {(task?.title || item.reminderAt) && (
          <div className="card-meta">
            {task?.title && (
              <div className={`card-task${task.done ? ' is-done' : ''}`}>
                <button
                  type="button"
                  className={`task-check${task.done ? ' is-done' : ''}`}
                  onClick={onToggleTask}
                  role="checkbox"
                  aria-checked={task.done}
                  aria-label={task.done ? `Mark “${task.title}” as not done` : `Mark “${task.title}” as done`}
                  title={task.done ? 'Mark as not done' : 'Mark as done'}
                >
                  {task.done && <Icon name="check" size={12} strokeWidth={3} />}
                </button>
                <span className="card-task-title">
                  <Highlighted text={task.title} terms={terms} />
                </span>
                {due && (
                  <span className={`pill ${task.done ? 'pill-emerald' : overdue ? 'pill-rose' : 'pill-amber'}`}>
                    {task.done ? 'Done' : overdue ? due : due.replace(/^Due /, '')}
                  </span>
                )}
              </div>
            )}
            {item.reminderAt ? (
              <div className={`card-reminder${reminderOverdue ? ' is-overdue' : ''}${item.reminderNotifiedAt ? ' is-sent' : ''}`}>
                <Icon name={item.reminderNotifiedAt ? 'check' : reminderOverdue ? 'bellRing' : 'bell'} size={13} />
                <span>
                  {item.reminderNotifiedAt
                    ? `Reminder sent · ${formatDateTime(item.reminderAt)}`
                    : reminderOverdue
                      ? `Reminder due · ${formatDateTime(item.reminderAt)}`
                      : formatDateTime(item.reminderAt)}
                </span>
              </div>
            ) : null}
          </div>
        )}

        <footer className="card-foot">
          <span className="card-saved" title={new Date(item.savedAt).toLocaleString()}>
            <Icon name="clock" size={12} /> Saved {formatRelativeTime(item.savedAt).toLowerCase()}
          </span>
          <div className="card-actions">
            <button type="button" className="icon-btn sm" onClick={onDelete} title="Delete saved item" aria-label="Delete saved item">
              <Icon name="trash" size={15} />
            </button>
            <button type="button" className="btn btn-soft btn-sm card-open" onClick={onOpen}>
              Open <Icon name="arrowRight" size={13} />
            </button>
          </div>
        </footer>
      </div>
    </article>
  );
});

function hostLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/$/, '');
    return `${parsed.hostname.replace(/^www\./, '')}${path && path !== '/feed' ? truncate(path, 26) : ''}`;
  } catch {
    return 'linkedin.com';
  }
}
