import { useCallback, useEffect, useRef, useState } from 'react';
import { BrandMark, Icon } from '../ui/Icon';
import { formatRelativeTime, isLinkedInUrl } from '../lib/utils';
import { getAppVersion } from '../lib/version';
import { getAllItems } from '../lib/db';
import { onRuntimeMessage } from '../lib/messages';
import { displayAuthor, recentExcerpt, selectRecentItems } from '../lib/recent';
import { getRecentThumbnail } from '../lib/thumbnails';
import { themeToggleLabel } from '../lib/theme';
import { useTheme } from '../ui/useTheme';
import type { SavedItem } from '../lib/types';

type PageState = 'loading' | 'connected' | 'not-linkedin' | 'unreachable';

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function pingContent(tab: chrome.tabs.Tab): Promise<boolean> {
  if (tab.id === undefined) return false;
  try {
    const response = (await chrome.tabs.sendMessage(tab.id, { type: 'PV_PING' })) as { ok?: boolean } | undefined;
    if (response?.ok) return true;
  } catch {
    // The tab may predate the extension reload; inject the declared content script once.
  }
  if (!isLinkedInUrl(tab.url)) return false;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    const response = (await chrome.tabs.sendMessage(tab.id, { type: 'PV_PING' })) as { ok?: boolean } | undefined;
    return Boolean(response?.ok);
  } catch {
    return false;
  }
}

function openItem(id: string): void {
  void chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html?item=${encodeURIComponent(id)}`) });
}

function openDashboard(): void {
  void chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
}

function openLinkedIn(): void {
  void chrome.tabs.create({ url: 'https://www.linkedin.com/feed/' });
}

function PrivacyHint() {
  return (
    <div className="sp-hint-card">
      <Icon name="lock" size={16} />
      <p>Saves, screenshots and OCR stay in this browser profile. Nothing is uploaded.</p>
    </div>
  );
}

function RecentSaves({ items, thumbnails }: { items: SavedItem[]; thumbnails: Record<string, string> }) {
  return (
    <section className="sp-recent" aria-label="Recent saves">
      <div className="sp-recent-head">
        <h2 className="sp-recent-title">Recent saves</h2>
        {items.length > 0 && <span className="sp-recent-count">{items.length}</span>}
      </div>
      {items.length === 0 ? (
        <p className="sp-recent-empty">
          No saves yet. Use <strong>Save to PostVault</strong> on a LinkedIn post.
        </p>
      ) : (
        <ul className="sp-recent-list">
          {items.map((item) => {
            const author = displayAuthor(item);
            const thumb = thumbnails[item.id];
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="sp-recent-row"
                  onClick={() => openItem(item.id)}
                  title={`Open ${author}’s saved post in the dashboard`}
                >
                  <span className={`sp-recent-thumb${thumb ? ' has-image' : ''}`} data-has-screenshot={item.hasScreenshot ? 'true' : 'false'}>
                    {thumb ? (
                      <img src={thumb} alt="" data-thumbnail={item.id} />
                    ) : (
                      <Icon name={item.hasScreenshot ? 'camera' : 'note'} size={15} />
                    )}
                  </span>
                  <span className="sp-recent-body">
                    <span className="sp-recent-top">
                      <strong className="sp-recent-author">{author}</strong>
                      <span className="sp-recent-time">{formatRelativeTime(item.savedAt)}</span>
                    </span>
                    <span className="sp-recent-excerpt">{recentExcerpt(item)}</span>
                  </span>
                  <span className="sp-recent-chevron" aria-hidden="true">
                    <Icon name="chevronRight" size={14} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function LoadingView() {
  return (
    <div className="sp-scan" aria-busy="true">
      <div className="skeleton" style={{ width: '42%', height: 12, borderRadius: 6 }} />
      <div className="skeleton" style={{ width: '82%', height: 34, borderRadius: 10, marginTop: 14 }} />
      <div className="skeleton" style={{ width: '94%', height: 14, borderRadius: 6, marginTop: 12 }} />
      <p className="sp-loading-note">
        <span className="spinner" /> Connecting to LinkedIn…
      </p>
    </div>
  );
}

function ConnectedView() {
  return (
    <div className="sp-empty">
      <div className="sp-empty-icon sp-empty-icon--in">
        <Icon name="linkedin" size={28} />
      </div>
      <h1 className="serif sp-title">Connected to LinkedIn.</h1>
      <p className="sp-sub">
        Click the <strong>Save to PostVault</strong> button on any post right in your feed to save it instantly.
      </p>
      <div className="sp-empty-actions">
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={openLinkedIn}>
          <Icon name="linkedin" size={16} /> Open feed
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={openDashboard}>
          <Icon name="layers" size={16} /> Open dashboard
        </button>
      </div>
      <PrivacyHint />
    </div>
  );
}

function NotLinkedInView() {
  return (
    <div className="sp-empty">
      <div className="sp-empty-icon">
        <Icon name="linkedin" size={28} />
      </div>
      <h1 className="serif sp-title">PostVault lives on LinkedIn.</h1>
      <p className="sp-sub">Open your LinkedIn feed, then use the Save to PostVault button under each post.</p>
      <div className="sp-empty-actions">
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={openLinkedIn}>
          <Icon name="linkedin" size={16} /> Open LinkedIn
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={openDashboard}>
          <Icon name="layers" size={16} /> Open dashboard
        </button>
      </div>
      <PrivacyHint />
    </div>
  );
}

function UnreachableView() {
  return (
    <div className="sp-empty">
      <div className="sp-empty-icon">
        <Icon name="alert" size={26} />
      </div>
      <h1 className="serif sp-title">Reload LinkedIn to connect.</h1>
      <p className="sp-sub">This LinkedIn tab isn’t ready yet. Refresh it, then use the Save to PostVault button in your feed.</p>
      <div className="sp-empty-actions">
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={openLinkedIn}>
          <Icon name="linkedin" size={16} /> Open feed
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={openDashboard}>
          <Icon name="layers" size={16} /> Open dashboard
        </button>
      </div>
      <PrivacyHint />
    </div>
  );
}

export default function App() {
  const [pageState, setPageState] = useState<PageState>('loading');
  const checkSeq = useRef(0);
  const [recent, setRecent] = useState<SavedItem[] | null>(null);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const { theme, toggleTheme } = useTheme();
  const toggleLabel = themeToggleLabel(theme);

  const reloadRecent = useCallback(async () => {
    try {
      const all = await getAllItems();
      setRecent(selectRecentItems(all));
    } catch {
      setRecent((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    void reloadRecent();
    const unsubscribe = onRuntimeMessage((message) => {
      if (message.type === 'ITEM_CHANGED') void reloadRecent();
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reloadRecent();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reloadRecent]);

  useEffect(() => {
    let cancelled = false;
    const list = recent ?? [];
    void (async () => {
      const entries = await Promise.all(
        list.filter((item) => item.hasScreenshot).map(async (item) => [item.id, await getRecentThumbnail(item.id)] as const),
      );
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [id, url] of entries) {
        if (url) next[id] = url;
      }
      setThumbnails(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [recent]);

  const checkConnection = useCallback(async (initial = false) => {
    const seq = ++checkSeq.current;
    if (initial) setPageState('loading');
    try {
      const activeTab = await getActiveTab();
      if (seq !== checkSeq.current) return;
      if (!activeTab || !isLinkedInUrl(activeTab.url)) {
        setPageState('not-linkedin');
        return;
      }
      const connected = await pingContent(activeTab);
      if (seq !== checkSeq.current) return;
      setPageState(connected ? 'connected' : 'unreachable');
    } catch {
      if (seq === checkSeq.current) setPageState('unreachable');
    }
  }, []);

  useEffect(() => {
    void checkConnection(true);

    const onActivated = () => {
      void checkConnection(false);
    };
    const onUpdated = (_tabId: number, changeInfo: { url?: string; status?: string }, updatedTab: chrome.tabs.Tab) => {
      if (!updatedTab.active) return;
      if (changeInfo.url || changeInfo.status === 'complete') void checkConnection(false);
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);

    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [checkConnection]);

  return (
    <div className="sp-shell">
      <header className="sp-top">
        <div className="sp-brand">
          <BrandMark size={32} />
          <div>
            <div className="sp-brand-name">PostVault</div>
            <div className="sp-brand-tag">
              Your LinkedIn memory <span className="sp-version">v{getAppVersion()}</span>
            </div>
          </div>
        </div>
        <div className="sp-top-actions">
          <button
            type="button"
            className="icon-btn sm sp-theme-toggle"
            onClick={toggleTheme}
            aria-label={toggleLabel}
            aria-pressed={theme === 'dark'}
            title={toggleLabel}
            data-theme-toggle="true"
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
          </button>
          <button type="button" className="sp-dashboard-link" onClick={openDashboard} title="Open dashboard">
            <Icon name="layers" size={15} />
            <span>Dashboard</span>
          </button>
        </div>
      </header>

      <main className="sp-main">
        {pageState === 'loading' && <LoadingView />}
        {pageState === 'connected' && <ConnectedView />}
        {pageState === 'not-linkedin' && <NotLinkedInView />}
        {pageState === 'unreachable' && <UnreachableView />}
        {recent !== null && <RecentSaves items={recent} thumbnails={thumbnails} />}
      </main>
    </div>
  );
}
