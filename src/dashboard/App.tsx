import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, BrandMark } from '../ui/Icon';
import { extractPostDeadline } from '../lib/deadlines';
import { assignedCategories } from '../lib/categories';
import { deleteItem, deleteProfileSnapshot, getAllItems, getAllProfileSnapshots } from '../lib/db';
import { onRuntimeMessage, sendMessage } from '../lib/messages';
import { findMatchingProfileForPost, groupProfileSnapshots } from '../lib/profile-snapshots';
import {
  collectTagStats,
  highlightTerms as getHighlightTerms,
  parseQuery,
  searchItems,
  type LibraryFilter,
  type LibrarySort,
} from '../lib/search';
import { getSettings } from '../lib/settings';
import { DEFAULT_SETTINGS, type ProfileSnapshot, type SavedCategory, type SavedItem, type Settings } from '../lib/types';
import { formatDateTime, truncate } from '../lib/utils';
import { persistItem, setReminder, setTaskDone, snoozeReminder } from './actions';
import { DetailDrawer } from './components/DetailDrawer';
import { EmptyState } from './components/EmptyState';
import { LibraryView } from './components/LibraryView';
import { ConfirmDialog, Lightbox, Toasts, type ConfirmRequest, type LightboxState, type Toast } from './components/Overlays';
import { ProfilesView } from './components/ProfilesView';
import { RemindersView } from './components/RemindersView';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar, type View } from './components/Sidebar';
import { TagsView } from './components/TagsView';
import { TasksView } from './components/TasksView';

const DAY = 86_400_000;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function openLinkedIn(): void {
  void chrome.tabs.create({ url: 'https://www.linkedin.com/feed/' });
}

export default function App() {
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [profileSnapshots, setProfileSnapshots] = useState<ProfileSnapshot[]>([]);
  const [highlightedSnapshotId, setHighlightedSnapshotId] = useState<string | null>(null);
  const [view, setView] = useState<View>('library');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [sortChoice, setSortChoice] = useState<LibrarySort | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [welcome, setWelcome] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const drawerCloseRef = useRef<(() => void) | null>(null);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastSeq = useRef(0);
  const toastTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  // ----- Toasts ------------------------------------------------------------

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimers.current.get(id);
    if (timer) clearTimeout(timer);
    toastTimers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, kind: Toast['kind'] = 'info') => {
      const id = ++toastSeq.current;
      setToasts((current) => [...current.slice(-2), { id, message, kind }]);
      const timer = setTimeout(() => {
        toastTimers.current.delete(id);
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, kind === 'error' ? 7500 : 4500);
      toastTimers.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  // ----- Data loading ------------------------------------------------------

  const reloadAll = useCallback(async () => {
    try {
      const [all, snaps] = await Promise.all([getAllItems(), getAllProfileSnapshots()]);
      setItems(all);
      setProfileSnapshots(snaps);
      setSelectedId((current) => (current && all.some((item) => item.id === current) ? current : null));
    } catch (error) {
      setItems((current) => current ?? []);
      pushToast(`Couldn’t read the local library: ${errorMessage(error)}`, 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const itemParam = params.get('item');
    const viewParam = params.get('view');
    const snapshotParam = params.get('snapshot');
    if (params.get('welcome') === '1') setWelcome(true);
    if (viewParam === 'profiles') setView('profiles');
    if (snapshotParam) setHighlightedSnapshotId(snapshotParam);
    if (itemParam || params.has('welcome') || viewParam || snapshotParam) {
      // Clean the address bar so a refresh doesn't reopen the drawer.
      window.history.replaceState(null, '', window.location.pathname);
    }

    void (async () => {
      try {
        const [all, snaps] = await Promise.all([getAllItems(), getAllProfileSnapshots()]);
        if (cancelled) return;
        setItems(all);
        setProfileSnapshots(snaps);
        if (itemParam && all.some((item) => item.id === itemParam)) setSelectedId(itemParam);
      } catch (error) {
        if (cancelled) return;
        setItems([]);
        pushToast(`Couldn’t read the local library: ${errorMessage(error)}`, 'error');
      }
    })();

    void getSettings().then((value) => {
      if (!cancelled) setSettings(value);
    });

    const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== 'local' || !changes['postvault.settings']) return;
      void getSettings().then((value) => setSettings(value));
    };
    chrome.storage.onChanged.addListener(onStorageChanged);

    const unsubscribe = onRuntimeMessage((message) => {
      if (
        (message.type !== 'ITEM_CHANGED' || typeof message.id !== 'string') &&
        message.type !== 'PROFILE_SNAPSHOTS_UPDATED'
      ) {
        return;
      }
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      // Coalesce bursts (OCR finishing then AI finishing) into one refresh.
      reloadTimerRef.current = setTimeout(() => {
        reloadTimerRef.current = null;
        void reloadAll();
      }, 90);
    });

    return () => {
      cancelled = true;
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      unsubscribe();
      chrome.storage.onChanged.removeListener(onStorageChanged);
    };
  }, [pushToast, reloadAll]);

  // ----- Keyboard shortcuts ------------------------------------------------

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable),
      );

      if (event.key === 'Escape') {
        if (lightbox) {
          setLightbox(null);
          return;
        }
        if (confirmRequest) {
          if (!confirmBusy) setConfirmRequest(null);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (selectedId) {
          drawerCloseRef.current?.();
        }
        return;
      }

      const isSearchShortcut = (event.key === '/' && !typing) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k');
      if (isSearchShortcut) {
        if (lightbox || confirmRequest || settingsOpen) return;
        event.preventDefault();
        setView('library');
        requestAnimationFrame(() => {
          searchRef.current?.focus();
          searchRef.current?.select();
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox, confirmRequest, confirmBusy, settingsOpen, selectedId]);

  // ----- Derived data ------------------------------------------------------

  const allItems = useMemo(() => items ?? [], [items]);
  const profileGroups = useMemo(() => groupProfileSnapshots(profileSnapshots), [profileSnapshots]);
  const deferredQuery = useDeferredValue(query);
  const parsed = useMemo(() => parseQuery(deferredQuery), [deferredQuery]);
  const hasTextQuery = parsed.terms.length > 0 || parsed.phrases.length > 0;
  const effectiveSort: LibrarySort = sortChoice ?? (hasTextQuery ? 'relevance' : 'newest');
  const hits = useMemo(
    () => searchItems(allItems, deferredQuery, { tag: activeTag, filter, sort: effectiveSort }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allItems, deferredQuery, activeTag, filter, effectiveSort],
  );
  const terms = useMemo(() => (hasTextQuery ? getHighlightTerms(parsed) : []), [hasTextQuery, parsed]);
  const counts = useMemo(
    () => ({
      library: allItems.length,
      profiles: profileGroups.length,
      deadlines: allItems.filter((item) => Boolean(extractPostDeadline(item.text))).length,
      tasks: allItems.filter((item) => item.task?.title && !item.task.done).length,
      reminders: allItems.filter((item) => item.reminderAt && !item.reminderNotifiedAt && item.reminderAt > Date.now()).length,
      tags: collectTagStats(allItems).length,
      learning: allItems.filter((item) => assignedCategories(item).includes('Learning')).length,
      action: allItems.filter((item) => assignedCategories(item).includes('Action/Task')).length,
      jobs: allItems.filter((item) => assignedCategories(item).includes('Job Opportunity')).length,
      events: allItems.filter((item) => assignedCategories(item).includes('Event')).length,
    }),
    [allItems, profileGroups],
  );
  const selectedItem = useMemo(
    () => (selectedId ? allItems.find((item) => item.id === selectedId) ?? null : null),
    [allItems, selectedId],
  );
  const selectedProfileGroup = useMemo(
    () => (selectedItem ? findMatchingProfileForPost(selectedItem, profileGroups) : null),
    [selectedItem, profileGroups],
  );
  const activeCategory: SavedCategory | null =
    view === 'category-learning'
      ? 'Learning'
      : view === 'category-action'
        ? 'Action/Task'
        : view === 'category-jobs'
          ? 'Job Opportunity'
          : view === 'category-events'
            ? 'Event'
            : null;
  const categoryItems = activeCategory ? allItems.filter((item) => assignedCategories(item).includes(activeCategory)) : allItems;
  const categoryHits = activeCategory ? hits.filter((hit) => assignedCategories(hit.item).includes(activeCategory)) : hits;

  const upsertItem = useCallback((updated: SavedItem) => {
    setItems((current) => (current ? current.map((item) => (item.id === updated.id ? updated : item)) : current));
  }, []);

  // ----- Navigation --------------------------------------------------------

  const scrollMainTop = () => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const navigate = useCallback((next: View) => {
    setView(next);
    if (next.startsWith('category-')) {
      setQuery('');
      setFilter('all');
      setSortChoice(null);
      setActiveTag(null);
    }
  }, []);

  // Every view starts at the top, even when the previous view was scrolled or
  // the click that switched views nudged the scroll container.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [view]);

  const openItem = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  const registerDrawerClose = useCallback((fn: (() => void) | null) => {
    drawerCloseRef.current = fn;
  }, []);

  const openTag = useCallback(
    (tag: string) => {
      setActiveTag(tag);
      setQuery('');
      setFilter('all');
      setSortChoice(null);
      setView('library');
      scrollMainTop();
    },
    [],
  );

  const clearSearch = useCallback(() => {
    setQuery('');
    setFilter('all');
    setActiveTag(null);
    setSortChoice(null);
  }, []);

  const dismissWelcome = useCallback(() => setWelcome(false), []);

  // ----- Item actions ------------------------------------------------------

  const handleToggleTask = useCallback(
    async (item: SavedItem) => {
      if (!item.task) return;
      const updated = setTaskDone(item, !item.task.done);
      // Optimistic update keeps the checkbox snappy.
      upsertItem(updated);
      try {
        const persisted = await persistItem(updated);
        upsertItem(persisted);
      } catch (error) {
        upsertItem(item);
        pushToast(`Couldn’t update the task: ${errorMessage(error)}`, 'error');
      }
    },
    [pushToast, upsertItem],
  );

  const handleSnooze = useCallback(
    async (item: SavedItem) => {
      if (!item.reminderAt) return;
      const target = Math.max(Date.now(), item.reminderAt) + DAY;
      try {
        const persisted = await persistItem(snoozeReminder(item, target));
        upsertItem(persisted);
        pushToast(`Snoozed to ${formatDateTime(target)}.`, 'success');
      } catch (error) {
        pushToast(`Couldn’t snooze the reminder: ${errorMessage(error)}`, 'error');
      }
    },
    [pushToast, upsertItem],
  );

  const handleClearReminder = useCallback(
    async (item: SavedItem) => {
      if (!item.reminderAt) return;
      try {
        const persisted = await persistItem(setReminder(item, null));
        upsertItem(persisted);
        pushToast('Reminder cleared.', 'success');
      } catch (error) {
        pushToast(`Couldn’t clear the reminder: ${errorMessage(error)}`, 'error');
      }
    },
    [pushToast, upsertItem],
  );

  const handleRetry = useCallback(
    (item: SavedItem) => {
      void sendMessage({ type: 'RETRY_PROCESSING', id: item.id });
      pushToast(item.hasScreenshot && item.ocr.status !== 'done' ? 'Retrying on-device OCR…' : 'Working on it — this item updates automatically when it finishes.', 'info');
    },
    [pushToast],
  );

  const handleDeleteRequest = useCallback(
    (item: SavedItem) => {
      const label = item.kind === 'post' ? truncate(item.text || item.author.name, 54) : truncate(item.pageTitle || item.author.name, 54);
      setConfirmRequest({
        title: 'Delete this saved item?',
        message: `“${label || item.author.name}” — its screenshot, notes, tags, task and reminder will be permanently removed from this browser.`,
        confirmLabel: 'Delete item',
        danger: true,
        onConfirm: async () => {
          await deleteItem(item.id);
          setItems((current) => (current ? current.filter((entry) => entry.id !== item.id) : current));
          setSelectedId((current) => (current === item.id ? null : current));
          setLightbox(null);
          void sendMessage({ type: 'ITEM_DELETED', id: item.id });
          pushToast('Item deleted.', 'success');
        },
      });
    },
    [pushToast],
  );

  const runConfirm = useCallback(async () => {
    if (!confirmRequest) return;
    setConfirmBusy(true);
    try {
      await confirmRequest.onConfirm();
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setConfirmBusy(false);
      setConfirmRequest(null);
    }
  }, [confirmRequest, pushToast]);

  const handleDataChanged = useCallback(async () => {
    await reloadAll();
    void sendMessage({ type: 'RESCHEDULE_REMINDERS' });
  }, [reloadAll]);

  const handleDeleteProfileSnapshot = useCallback(
    async (snapshot: ProfileSnapshot) => {
      try {
        await deleteProfileSnapshot(snapshot.id);
        setProfileSnapshots((current) => current.filter((s) => s.id !== snapshot.id));
        pushToast(`Deleted profile snapshot for ${snapshot.name}.`, 'info');
      } catch (error) {
        pushToast(`Couldn’t delete snapshot: ${errorMessage(error)}`, 'error');
      }
    },
    [pushToast],
  );

  const handleFilterPostsByAuthor = useCallback((authorName: string) => {
    setActiveTag(null);
    setFilter('all');
    setSortChoice(null);
    setQuery(authorName);
    setView('library');
    scrollMainTop();
  }, []);

  const openProfileSnapshot = useCallback((snapshotId: string) => {
    setSelectedId(null);
    setHighlightedSnapshotId(snapshotId);
    setView('profiles');
    scrollMainTop();
  }, []);

  // ----- Render ------------------------------------------------------------

  const loading = items === null;
  const isEmpty = !loading && allItems.length === 0;

  return (
    <div className="dash">
      <Sidebar view={view} counts={counts} onNavigate={navigate} onOpenSettings={() => setSettingsOpen(true)} onOpenLinkedIn={openLinkedIn} />

      <main className="dash-main" ref={mainRef}>
        {welcome && !isEmpty && (
          <div className="welcome-banner" role="status">
            <span className="welcome-banner-icon">
              <Icon name="sparkles" size={15} />
            </span>
            <p>
              <strong>Welcome to PostVault.</strong> Pin it to your toolbar, open a LinkedIn post and click the icon to save it — with a screenshot, notes, tasks and reminders.
            </p>
            <button type="button" className="icon-btn sm" onClick={dismissWelcome} aria-label="Dismiss welcome message">
              <Icon name="x" size={15} />
            </button>
          </div>
        )}

        {view === 'profiles' ? (
          <ProfilesView
            snapshots={profileSnapshots}
            allItems={allItems}
            highlightedSnapshotId={highlightedSnapshotId}
            onClearHighlight={() => setHighlightedSnapshotId(null)}
            onDeleteSnapshot={handleDeleteProfileSnapshot}
            onFilterPostsByAuthor={handleFilterPostsByAuthor}
            onToast={pushToast}
          />
        ) : isEmpty ? (
          <EmptyState welcome={welcome} onOpenLinkedIn={openLinkedIn} onDismissWelcome={dismissWelcome} />
        ) : (
          <>
            {(view === 'library' || view === 'deadlines' || activeCategory) && (
              <LibraryView
                allItems={
                  view === 'deadlines'
                    ? allItems.filter((item) => Boolean(extractPostDeadline(item.text)))
                    : categoryItems
                }
                hits={
                  view === 'deadlines'
                    ? hits
                        .filter((hit) => Boolean(extractPostDeadline(hit.item.text)))
                        .sort((a, b) => {
                          const ta = extractPostDeadline(a.item.text)?.timestamp ?? Number.MAX_SAFE_INTEGER;
                          const tb = extractPostDeadline(b.item.text)?.timestamp ?? Number.MAX_SAFE_INTEGER;
                          return ta - tb;
                        })
                    : categoryHits
                }
                category={activeCategory ?? undefined}
                loading={loading}
                query={query}
                onQueryChange={setQuery}
                filter={filter}
                onFilterChange={setFilter}
                sort={effectiveSort}
                onSortChange={(next) => setSortChoice(next === 'newest' && !hasTextQuery ? null : next)}
                activeTag={activeTag}
                onClearTag={() => setActiveTag(null)}
                highlightTerms={terms}
                searchRef={searchRef}
                onOpenItem={openItem}
                onToggleTask={(item) => void handleToggleTask(item)}
                onDeleteItem={handleDeleteRequest}
                onOpenTag={openTag}
                onClearSearch={clearSearch}
                onOpenLinkedIn={openLinkedIn}
                profileGroups={profileGroups}
                onOpenProfile={openProfileSnapshot}
              />
            )}
            {view === 'tasks' && (
              <TasksView
                items={allItems}
                onToggleTask={(item) => void handleToggleTask(item)}
                onOpenItem={openItem}
                onGoLibrary={() => navigate('library')}
              />
            )}
            {view === 'reminders' && (
              <RemindersView
                items={allItems}
                onSnooze={(item) => void handleSnooze(item)}
                onClearReminder={(item) => void handleClearReminder(item)}
                onOpenItem={openItem}
                onGoLibrary={() => navigate('library')}
              />
            )}
            {view === 'tags' && <TagsView items={allItems} onSelectTag={openTag} onGoLibrary={() => navigate('library')} />}
          </>
        )}

        {loading && (
          <div className="app-loading">
            <BrandMark size={40} />
            <span className="app-loading-text">
              <span className="spinner" /> Opening your library…
            </span>
          </div>
        )}
      </main>

      {selectedItem && (
        <DetailDrawer
          key={selectedItem.id}
          item={selectedItem}
          aiEnabled={settings.aiEnabled}
          onClose={() => setSelectedId(null)}
          onRegisterClose={registerDrawerClose}
          onUpdated={upsertItem}
          onDelete={handleDeleteRequest}
          onOpenLightbox={setLightbox}
          onOpenTag={openTag}
          onToast={pushToast}
          onOpenSettings={() => setSettingsOpen(true)}
          onRetry={handleRetry}
          profileGroup={selectedProfileGroup}
          onOpenProfile={openProfileSnapshot}
        />
      )}

      {lightbox && <Lightbox state={lightbox} onClose={() => setLightbox(null)} />}

      {settingsOpen && (
        <SettingsModal
          items={allItems}
          onClose={() => setSettingsOpen(false)}
          onDataChanged={handleDataChanged}
          onToast={pushToast}
          onConfirm={setConfirmRequest}
        />
      )}

      {confirmRequest && <ConfirmDialog request={confirmRequest} busy={confirmBusy} onCancel={() => setConfirmRequest(null)} onConfirm={() => void runConfirm()} />}

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
