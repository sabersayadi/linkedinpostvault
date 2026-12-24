import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BrandMark, Icon } from '../ui/Icon';
import { captureVisibleTab, cropScreenshot, normalizeFullScreenshot, type CapturedImage } from '../lib/capture';
import { getItem, getItemsByUrls, saveItemWithScreenshot } from '../lib/db';
import { attachScreenshot, createItem, isProcessing } from '../lib/items';
import { onRuntimeMessage, sendMessage } from '../lib/messages';
import { effectiveTags, tagEntries, type TagEntry } from '../lib/tags';
import type {
  CapturedPostRect,
  DetectedPost,
  ExtractedPage,
  SavedItem,
  ScanResult,
  ScreenshotInfo,
  ScreenshotRecord,
} from '../lib/types';
import {
  canonicalizeLinkedInUrl,
  formatDateTime,
  formatDueDate,
  fromDateInput,
  fromDatetimeLocal,
  initials,
  avatarGradient,
  isLinkedInUrl,
  nextMondayMorning,
  toDatetimeLocal,
  tomorrowMorning,
  truncate,
} from '../lib/utils';

type Phase = 'scan' | 'edit' | 'saved';
type PageState = 'loading' | 'connected' | 'no-posts' | 'not-linkedin' | 'error';

type Draft = { kind: 'post'; post: DetectedPost } | { kind: 'page'; page: ExtractedPage };

interface FormState {
  note: string;
  comment: string;
  taskTitle: string;
  taskDue: string;
  reminderAt: string;
  tags: string;
}

const BLANK_FORM: FormState = { note: '', comment: '', taskTitle: '', taskDue: '', reminderAt: '', tags: '' };

type ShotState =
  | { status: 'capturing' }
  | { status: 'none' }
  | { status: 'error'; error: string }
  | { status: 'ready'; captured: CapturedImage; previewUrl: string };

interface ToastState {
  id: number;
  message: string;
  kind: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function callContent<T>(tab: chrome.tabs.Tab, message: Record<string, unknown>): Promise<T | undefined> {
  if (tab.id === undefined) return undefined;
  try {
    return (await chrome.tabs.sendMessage(tab.id, message)) as T;
  } catch {
    if (!isLinkedInUrl(tab.url)) return undefined;
    try {
      // The content script is declared in the manifest, but tabs that were already open when the
      // extension was installed/reloaded won't have it yet. Inject it on demand, then retry.
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      return (await chrome.tabs.sendMessage(tab.id, message)) as T;
    } catch {
      return undefined;
    }
  }
}

async function captureTabWithRetry(windowId: number): Promise<string> {
  try {
    return await captureVisibleTab(windowId);
  } catch (error) {
    if (/MAX_CAPTURE|quota|exceed|rate/i.test(String(error))) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      return captureVisibleTab(windowId);
    }
    throw error;
  }
}

/** Scroll the chosen post into view, capture the visible tab, and crop to the post's rectangle. */
async function captureDraft(draft: Draft, tab: chrome.tabs.Tab): Promise<CapturedImage> {
  if (draft.kind === 'post') {
    const prep = await callContent<CapturedPostRect>(tab, { type: 'PV_PREPARE', key: draft.post.key });
    if (!prep?.ok || !prep.rect || !prep.viewport) {
      throw new Error(prep?.reason || 'Could not locate that post on the page. Refresh and try again.');
    }
    const active = await getActiveTab();
    if (!active || active.id !== tab.id) throw new Error('The active tab changed. Go back to the LinkedIn post and try again.');
    const dataUrl = await captureTabWithRetry(tab.windowId);
    return cropScreenshot(dataUrl, prep.rect, prep.viewport);
  }
  const active = await getActiveTab();
  if (!active || active.id !== tab.id) throw new Error('The active tab changed. Go back to the LinkedIn page and try again.');
  const dataUrl = await captureTabWithRetry(tab.windowId);
  return normalizeFullScreenshot(dataUrl);
}

function friendlyCaptureError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/activeTab|all_urls|permission|cannot access|chrome:\/\/|not allowed|Cannot access contents/i.test(message)) {
    return 'Chrome didn’t allow this capture. Click the PostVault icon on this tab once to re-enable screenshots, then try again.';
  }
  if (/tabs cannot be edited|cannot be scripted|showing error page/i.test(message)) {
    return 'This page isn’t ready to capture yet. Reload LinkedIn, then try again.';
  }
  return message || 'The screenshot could not be captured.';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function openDashboard(itemId?: string): void {
  const suffix = itemId ? `?item=${encodeURIComponent(itemId)}` : '';
  void chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html${suffix}`) });
}

function openLinkedIn(): void {
  void chrome.tabs.create({ url: 'https://www.linkedin.com/feed/' });
}

function draftFields(draft: Draft, form: FormState) {
  const reminderAt = fromDatetimeLocal(form.reminderAt);
  const common = {
    note: form.note,
    comment: form.comment,
    task: form.taskTitle.trim() ? { title: form.taskTitle, dueAt: fromDateInput(form.taskDue) } : null,
    reminderAt,
    manualTags: form.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
  };
  if (draft.kind === 'post') {
    return {
      ...common,
      kind: 'post' as const,
      url: draft.post.url,
      postUrn: draft.post.urn,
      author: draft.post.author,
      text: draft.post.text,
      pageTitle: draft.post.pageTitle,
    };
  }
  const page = draft.page;
  return {
    ...common,
    kind: (/\/pulse\//i.test(page.url) ? 'article' : 'page') as 'article' | 'page',
    url: page.url,
    author: { name: page.author || page.siteName || 'LinkedIn', headline: page.title },
    text: page.description || page.title,
    pageTitle: page.title,
  };
}

function buildScreenshot(item: SavedItem, captured: CapturedImage): { item: SavedItem; record: ScreenshotRecord } {
  const info: ScreenshotInfo = {
    id: item.id,
    width: captured.width,
    height: captured.height,
    mime: captured.mime,
    bytes: captured.bytes,
    brightness: captured.brightness,
    palette: captured.palette,
    capturedAt: item.savedAt,
  };
  const record: ScreenshotRecord = { ...info, blob: captured.blob };
  return { item: attachScreenshot(item, info), record };
}

function mediaLabel(post: DetectedPost): string | null {
  switch (post.mediaKind) {
    case 'image':
      return 'Image';
    case 'video':
      return 'Video';
    case 'document':
      return 'Document';
    case 'poll':
      return 'Poll';
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

export default function App() {
  const [phase, setPhase] = useState<Phase>('scan');
  const [pageState, setPageState] = useState<PageState>('loading');
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [savedMap, setSavedMap] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const [quickSavingKey, setQuickSavingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [form, setForm] = useState<FormState>(BLANK_FORM);
  const [shot, setShot] = useState<ShotState>({ status: 'none' });
  const [saving, setSaving] = useState(false);
  const [savedItem, setSavedItem] = useState<SavedItem | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const phaseRef = useRef<Phase>('scan');
  const savedRef = useRef<SavedItem | null>(null);
  const scanSeq = useRef(0);
  const captureSeq = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const rescanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);

  phaseRef.current = phase;
  savedRef.current = savedItem;

  const showToast = useCallback((message: string, kind: ToastState['kind'] = 'info', actionLabel?: string, onAction?: () => void) => {
    setToast({ id: Date.now(), message, kind, actionLabel, onAction });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast((current) => (current?.id === toast.id ? null : current)), toast.actionLabel ? 6000 : 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      revokePreview();
      if (rescanTimerRef.current) clearTimeout(rescanTimerRef.current);
    },
    [revokePreview],
  );

  const refresh = useCallback(async (initial = false) => {
    const seq = ++scanSeq.current;
    setScanning(true);
    if (initial) setPageState('loading');
    try {
      const activeTab = await getActiveTab();
      if (seq !== scanSeq.current) return;
      if (!activeTab || !isLinkedInUrl(activeTab.url)) {
        setScan(null);
        setSavedMap({});
        setPageState('not-linkedin');
        return;
      }
      const result = await callContent<ScanResult>(activeTab, { type: 'PV_SCAN' });
      if (seq !== scanSeq.current) return;
      if (!result || !result.supported) {
        setScan(null);
        setPageState('error');
        return;
      }
      setScan(result);
      setPageState(result.posts.length > 0 ? 'connected' : 'no-posts');
      try {
        const map = await getItemsByUrls(result.posts.map((post) => post.url));
        if (seq === scanSeq.current) setSavedMap(map);
      } catch {
        // Saved badges are a convenience; scanning should still succeed if IDB is unavailable.
      }
    } catch {
      if (seq === scanSeq.current) {
        setScan(null);
        setPageState('error');
      }
    } finally {
      if (seq === scanSeq.current) setScanning(false);
    }
  }, []);

  useEffect(() => {
    void refresh(true);

    const onActivated = () => {
      if (phaseRef.current === 'scan') void refresh(false);
    };
    const onUpdated = (_tabId: number, changeInfo: { url?: string; status?: string }, updatedTab: chrome.tabs.Tab) => {
      if (phaseRef.current !== 'scan' || !updatedTab.active) return;
      if (changeInfo.url || changeInfo.status === 'complete') void refresh(false);
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);

    const unsubscribe = onRuntimeMessage((message) => {
      if (message.type === 'ITEM_CHANGED' && typeof message.id === 'string') {
        const current = savedRef.current;
        if (current && current.id === message.id) {
          void getItem(current.id).then((fresh) => {
            if (fresh && savedRef.current?.id === fresh.id) setSavedItem(fresh);
          });
        }
      } else if (message.type === 'PV_POSTS_CHANGED') {
        if (phaseRef.current !== 'scan') return;
        if (rescanTimerRef.current) clearTimeout(rescanTimerRef.current);
        rescanTimerRef.current = setTimeout(() => {
          if (phaseRef.current === 'scan') void refresh(false);
        }, 260);
      }
    });

    return () => {
      unsubscribe();
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [refresh]);

  // ----- Screenshot capture -------------------------------------------------

  const runCapture = useCallback(
    async (target: Draft, tabInfo: chrome.tabs.Tab) => {
      const seq = ++captureSeq.current;
      revokePreview();
      setShot({ status: 'capturing' });
      try {
        const captured = await captureDraft(target, tabInfo);
        if (seq !== captureSeq.current) return;
        const previewUrl = URL.createObjectURL(captured.blob);
        previewUrlRef.current = previewUrl;
        setShot({ status: 'ready', captured, previewUrl });
      } catch (error) {
        if (seq !== captureSeq.current) return;
        setShot({ status: 'error', error: friendlyCaptureError(error) });
      }
    },
    [revokePreview],
  );

  const openEditor = useCallback(
    (nextDraft: Draft, tabInfo: chrome.tabs.Tab) => {
      phaseRef.current = 'edit';
      captureSeq.current += 1;
      revokePreview();
      setDraft(nextDraft);
      setForm(BLANK_FORM);
      setSavedItem(null);
      setSavedNotice(null);
      setShot({ status: 'none' });
      setPhase('edit');
      requestAnimationFrame(() => mainRef.current?.scrollTo({ top: 0 }));
      void runCapture(nextDraft, tabInfo);
    },
    [revokePreview, runCapture],
  );

  const startEditPost = useCallback(
    async (post: DetectedPost) => {
      const existingId = savedMap[post.url];
      if (existingId) {
        openDashboard(existingId);
        return;
      }
      const activeTab = await getActiveTab();
      if (!activeTab || !isLinkedInUrl(activeTab.url)) {
        showToast('Open the LinkedIn post again, then try once more.', 'error');
        return;
      }
      openEditor({ kind: 'post', post }, activeTab);
    },
    [openEditor, savedMap, showToast],
  );

  const startPageEdit = useCallback(async () => {
    const activeTab = await getActiveTab();
    if (!activeTab || !isLinkedInUrl(activeTab.url)) {
      showToast('Open a LinkedIn page first.', 'error');
      return;
    }
    let page = await callContent<ExtractedPage>(activeTab, { type: 'PV_EXTRACT_PAGE' });
    if (!page) {
      page = {
        title: (activeTab.title || 'LinkedIn page').replace(/\s*\|\s*LinkedIn\s*$/i, ''),
        url: canonicalizeLinkedInUrl(activeTab.url ?? ''),
        description: '',
        siteName: 'LinkedIn',
      };
    }
    openEditor({ kind: 'page', page }, activeTab);
  }, [openEditor, showToast]);

  const backToScan = useCallback(() => {
    captureSeq.current += 1;
    revokePreview();
    phaseRef.current = 'scan';
    setPhase('scan');
    setDraft(null);
    setShot({ status: 'none' });
    void refresh(false);
  }, [refresh, revokePreview]);

  const retake = useCallback(async () => {
    if (!draft) return;
    const activeTab = await getActiveTab();
    if (!activeTab || !isLinkedInUrl(activeTab.url)) {
      setShot({ status: 'error', error: 'Open the LinkedIn post again, then retry the capture.' });
      return;
    }
    await runCapture(draft, activeTab);
  }, [draft, runCapture]);

  const removeScreenshot = useCallback(() => {
    captureSeq.current += 1;
    revokePreview();
    setShot({ status: 'none' });
  }, [revokePreview]);

  // ----- Saving -------------------------------------------------------------

  // Clear preview bookkeeping and invalidate any in-flight capture (e.g. after saving).
  const clearCaptureUi = useCallback(() => {
    captureSeq.current += 1;
    revokePreview();
    setShot({ status: 'none' });
  }, [revokePreview]);

  const handleSave = useCallback(
    async (event?: FormEvent) => {
      event?.preventDefault();
      if (!draft || saving || shot.status === 'capturing') return;
      setSaving(true);
      try {
        const base = createItem(draftFields(draft, form));
        let item = base;
        let record: ScreenshotRecord | null = null;
        if (shot.status === 'ready') {
          const built = buildScreenshot(base, shot.captured);
          item = built.item;
          record = built.record;
        }
        await saveItemWithScreenshot(item, record);
        clearCaptureUi();
        setSavedItem(item);
        setSavedNotice(shot.status === 'error' ? 'Saved without a screenshot — capture wasn’t available.' : null);
        phaseRef.current = 'saved';
        setPhase('saved');
        setDraft(null);
        void sendMessage({ type: 'ITEM_CREATED', id: item.id });
        requestAnimationFrame(() => mainRef.current?.scrollTo({ top: 0 }));
      } catch (error) {
        showToast(`Couldn’t save this post: ${errorMessage(error)}`, 'error');
      } finally {
        setSaving(false);
      }
    },
    [clearCaptureUi, draft, form, saving, shot, showToast],
  );

  const quickSave = useCallback(
    async (post: DetectedPost) => {
      if (quickSavingKey) return;
      const existingId = savedMap[post.url];
      if (existingId) {
        showToast('Already in your vault.', 'info', 'Open', () => openDashboard(existingId));
        return;
      }
      const activeTab = await getActiveTab();
      if (!activeTab || !isLinkedInUrl(activeTab.url)) {
        showToast('Open the LinkedIn post again, then try once more.', 'error');
        return;
      }
      setQuickSavingKey(post.key);
      try {
        const nextDraft: Draft = { kind: 'post', post };
        let captured: CapturedImage | null = null;
        let notice: string | null = null;
        try {
          captured = await captureDraft(nextDraft, activeTab);
        } catch {
          notice = 'Saved as a bookmark — the screenshot wasn’t available.';
        }
        const base = createItem(draftFields(nextDraft, BLANK_FORM));
        let item = base;
        let record: ScreenshotRecord | null = null;
        if (captured) {
          const built = buildScreenshot(base, captured);
          item = built.item;
          record = built.record;
        }
        await saveItemWithScreenshot(item, record);
        revokePreview();
        setSavedItem(item);
        setSavedNotice(notice);
        phaseRef.current = 'saved';
        setPhase('saved');
        void sendMessage({ type: 'ITEM_CREATED', id: item.id });
        requestAnimationFrame(() => mainRef.current?.scrollTo({ top: 0 }));
      } catch (error) {
        showToast(`Couldn’t save this post: ${errorMessage(error)}`, 'error');
      } finally {
        setQuickSavingKey(null);
      }
    },
    [quickSavingKey, revokePreview, savedMap, showToast],
  );

  const saveAnother = useCallback(() => {
    captureSeq.current += 1;
    revokePreview();
    setSavedItem(null);
    setSavedNotice(null);
    setShot({ status: 'none' });
    phaseRef.current = 'scan';
    setPhase('scan');
    void refresh(false);
  }, [refresh, revokePreview]);

  const updateForm = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  }, []);

  // ----- Render -------------------------------------------------------------

  const contextLabel =
    phase === 'scan' && pageState === 'connected' && scan
      ? `LinkedIn connected · ${scan.posts.length} ${scan.posts.length === 1 ? 'post' : 'posts'} on screen`
      : phase !== 'scan'
        ? 'LinkedIn connected'
        : pageState === 'not-linkedin'
          ? 'No LinkedIn tab active'
          : pageState === 'loading'
            ? 'Looking at this page…'
            : 'LinkedIn connected';

  return (
    <div className="sp-shell">
      <header className="sp-top">
        <div className="sp-brand">
          <BrandMark size={32} />
          <div>
            <div className="sp-brand-name">PostVault</div>
            <div className="sp-brand-tag">Your LinkedIn memory</div>
          </div>
        </div>
        <button type="button" className="sp-dashboard-link" onClick={() => openDashboard()} title="Open dashboard">
          <Icon name="layers" size={15} />
          <span>Dashboard</span>
        </button>
      </header>

      <div className="sp-context">
        <span className={`sp-context-dot ${pageState === 'connected' || phase !== 'scan' ? 'on' : ''}`} />
        <span className="sp-context-text">{contextLabel}</span>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => {
            if (phaseRef.current === 'scan') void refresh(false);
          }}
          disabled={scanning || phase !== 'scan'}
          title="Rescan this page"
          aria-label="Rescan this page"
        >
          <Icon name="refresh" size={15} className={scanning ? 'spin' : undefined} />
        </button>
      </div>

      <main className="sp-main" ref={mainRef}>
        {phase === 'scan' && (
          <ScanView
            pageState={pageState}
            scan={scan}
            scanning={scanning}
            savedMap={savedMap}
            quickSavingKey={quickSavingKey}
            onOpenPost={(post) => void startEditPost(post)}
            onQuickSave={(post) => void quickSave(post)}
            onRefresh={() => void refresh(false)}
            onOpenLinkedIn={openLinkedIn}
            onOpenDashboard={() => openDashboard()}
            onSavePage={() => void startPageEdit()}
          />
        )}

        {phase === 'edit' && draft && (
          <EditorView
            draft={draft}
            form={form}
            shot={shot}
            saving={saving}
            onBack={backToScan}
            onUpdate={updateForm}
            onRetake={() => void retake()}
            onRemoveShot={removeScreenshot}
            onDropShot={() => {
              captureSeq.current += 1;
              setShot({ status: 'none' });
            }}
            onSubmit={(event) => void handleSave(event)}
          />
        )}

        {phase === 'saved' && savedItem && (
          <SavedView
            item={savedItem}
            notice={savedNotice}
            onOpenDashboard={() => openDashboard(savedItem.id)}
            onSaveAnother={saveAnother}
            onRetry={() => void sendMessage({ type: 'RETRY_PROCESSING', id: savedItem.id })}
          />
        )}
      </main>

      {toast && (
        <div className={`sp-toast sp-toast--${toast.kind}`} role="status">
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scan view
// ---------------------------------------------------------------------------

interface ScanViewProps {
  pageState: PageState;
  scan: ScanResult | null;
  scanning: boolean;
  savedMap: Record<string, string>;
  quickSavingKey: string | null;
  onOpenPost: (post: DetectedPost) => void;
  onQuickSave: (post: DetectedPost) => void;
  onRefresh: () => void;
  onOpenLinkedIn: () => void;
  onOpenDashboard: () => void;
  onSavePage: () => void;
}

function ScanView(props: ScanViewProps) {
  const { pageState, scan, scanning, savedMap, quickSavingKey } = props;

  if (pageState === 'loading' || (scanning && !scan && pageState !== 'not-linkedin')) {
    return (
      <div className="sp-scan" aria-busy="true">
        <div className="skeleton" style={{ width: '42%', height: 12, borderRadius: 6 }} />
        <div className="skeleton" style={{ width: '82%', height: 34, borderRadius: 10, marginTop: 14 }} />
        <div className="skeleton" style={{ width: '94%', height: 14, borderRadius: 6, marginTop: 12 }} />
        <div className="sp-skeleton-card">
          <div className="skeleton" style={{ width: 36, height: 36, borderRadius: '50%' }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: '48%', height: 12, borderRadius: 5 }} />
            <div className="skeleton" style={{ width: '70%', height: 10, borderRadius: 5, marginTop: 7 }} />
          </div>
          <div className="skeleton" style={{ width: '100%', height: 12, borderRadius: 5, marginTop: 16 }} />
          <div className="skeleton" style={{ width: '88%', height: 12, borderRadius: 5, marginTop: 8 }} />
        </div>
        <div className="sp-skeleton-card">
          <div className="skeleton" style={{ width: 36, height: 36, borderRadius: '50%' }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: '40%', height: 12, borderRadius: 5 }} />
            <div className="skeleton" style={{ width: '62%', height: 10, borderRadius: 5, marginTop: 7 }} />
          </div>
        </div>
        <p className="sp-loading-note">
          <span className="spinner" /> Looking for posts on this screen…
        </p>
      </div>
    );
  }

  if (pageState === 'not-linkedin') {
    return (
      <div className="sp-empty">
        <div className="sp-empty-icon sp-empty-icon--in">
          <Icon name="linkedin" size={28} />
        </div>
        <h1 className="serif sp-title">Start on LinkedIn.</h1>
        <p className="sp-sub">Open your feed or a single post, then click the PostVault icon on that tab so it can see the page.</p>
        <div className="sp-empty-actions">
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={props.onOpenLinkedIn}>
            <Icon name="linkedin" size={16} /> Open LinkedIn
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={props.onOpenDashboard}>
            <Icon name="layers" size={16} /> Open dashboard
          </button>
        </div>
        <div className="sp-hint-card">
          <Icon name="lock" size={16} />
          <p>Saves, screenshots and OCR stay in this browser profile. Nothing is uploaded.</p>
        </div>
      </div>
    );
  }

  if (pageState === 'error') {
    return (
      <div className="sp-empty">
        <div className="sp-empty-icon">
          <Icon name="alert" size={26} />
        </div>
        <h1 className="serif sp-title">Couldn’t read this page.</h1>
        <p className="sp-sub">Reload LinkedIn, then scan again. Tabs that were open before installing PostVault sometimes need one refresh.</p>
        <div className="sp-empty-actions">
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={props.onRefresh}>
            <Icon name="refresh" size={16} /> Scan again
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={props.onOpenDashboard}>
            <Icon name="layers" size={16} /> Open dashboard
          </button>
        </div>
      </div>
    );
  }

  if (pageState === 'no-posts' || !scan) {
    return (
      <div className="sp-empty">
        <div className="sp-empty-icon">
          <Icon name="search" size={26} />
        </div>
        <h1 className="serif sp-title">No posts in view.</h1>
        <p className="sp-sub">Scroll a post into the middle of your feed, then scan again — or save this LinkedIn page as a link with a screenshot.</p>
        <div className="sp-empty-actions">
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={props.onRefresh}>
            <Icon name="refresh" size={16} className={scanning ? 'spin' : undefined} /> {scanning ? 'Scanning…' : 'Scan again'}
          </button>
          <button type="button" className="btn btn-secondary btn-lg btn-block" onClick={props.onSavePage}>
            <Icon name="link" size={16} /> Save this page as a link
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={props.onOpenDashboard}>
            <Icon name="layers" size={16} /> Open dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sp-scan">
      <div className="sp-hero">
        <p className="sp-eyebrow">Visible on this page</p>
        <h1 className="serif sp-title">What caught your eye?</h1>
        <p className="sp-sub">Pick a post to save it with a screenshot, note, task or reminder.</p>
      </div>

      <div className="sp-post-list">
        {scan.posts.map((post) => {
          const savedId = savedMap[post.url];
          const quickBusy = quickSavingKey === post.key;
          const media = mediaLabel(post);
          return (
            <article key={post.key} className={`sp-post${savedId ? ' is-saved' : ''}`}>
              <button
                type="button"
                className="sp-post-main"
                onClick={() => props.onOpenPost(post)}
                aria-label={savedId ? `Open saved post by ${post.author.name}` : `Add a note to ${post.author.name}’s post`}
              >
                <div className="sp-post-head">
                  <span className="avatar" style={{ width: 34, height: 34, fontSize: 11.5, background: avatarGradient(post.author.name) }}>
                    {initials(post.author.name)}
                  </span>
                  <span className="sp-post-who">
                    <strong>{post.author.name}</strong>
                    <span>{post.author.headline || 'LinkedIn'}</span>
                  </span>
                  {media && (
                    <span className="sp-media-pill">
                      <Icon name={media === 'Image' ? 'image' : 'layers'} size={11} /> {media}
                    </span>
                  )}
                </div>
                <p className={`sp-post-snippet${post.text ? '' : ' is-placeholder'}`}>{post.snippet}</p>
                <div className="sp-post-foot">
                  {savedId ? (
                    <span className="sp-saved-label">
                      <Icon name="check" size={13} /> Saved · Open
                    </span>
                  ) : (
                    <span className="sp-open-label">
                      Add a note or task <Icon name="arrowRight" size={13} />
                    </span>
                  )}
                  {post.metrics?.reactions && <span className="sp-metric">{post.metrics.reactions} reactions</span>}
                </div>
              </button>
              {!savedId && (
                <button
                  type="button"
                  className="sp-quick"
                  onClick={() => props.onQuickSave(post)}
                  disabled={quickSavingKey !== null}
                  title="Quick save with screenshot"
                  aria-label={`Quick save ${post.author.name}’s post with a screenshot`}
                >
                  {quickBusy ? <span className="spinner" /> : <Icon name="bookmark" size={17} />}
                </button>
              )}
              {savedId && (
                <span className="sp-saved-corner" aria-hidden="true">
                  <Icon name="bookmarkFill" size={14} />
                </span>
              )}
            </article>
          );
        })}
      </div>

      <button type="button" className="sp-page-link" onClick={props.onSavePage}>
        <Icon name="link" size={14} /> Save this page as a link instead
      </button>

      <p className="sp-footnote">
        <Icon name="lock" size={12} /> Screenshots are cropped to the post and kept on this device.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor view
// ---------------------------------------------------------------------------

interface EditorViewProps {
  draft: Draft;
  form: FormState;
  shot: ShotState;
  saving: boolean;
  onBack: () => void;
  onUpdate: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  onRetake: () => void;
  onRemoveShot: () => void;
  onDropShot: () => void;
  onSubmit: (event: FormEvent) => void;
}

function EditorView({ draft, form, shot, saving, onBack, onUpdate, onRetake, onRemoveShot, onDropShot, onSubmit }: EditorViewProps) {
  const isPost = draft.kind === 'post';
  const name = isPost ? draft.post.author.name : draft.page.author || draft.page.siteName || 'LinkedIn';
  const headline = isPost ? draft.post.author.headline || 'LinkedIn' : draft.page.title;
  const reminderTs = fromDatetimeLocal(form.reminderAt);
  const taskDueTs = fromDateInput(form.taskDue);

  return (
    <div className="sp-edit">
      <div className="sp-edit-head">
        <button type="button" className="sp-back" onClick={onBack}>
          <Icon name="arrowLeft" size={15} /> Back to posts
        </button>
        <span className="sp-step">New save</span>
      </div>

      <h1 className="serif sp-title">{isPost ? 'Keep this post.' : 'Keep this page.'}</h1>
      <p className="sp-sub">Add as much or as little as you like. Auto-tags are generated after saving.</p>

      <div className="sp-draft">
        {isPost ? (
          <span className="avatar" style={{ width: 36, height: 36, fontSize: 12, background: avatarGradient(name) }}>
            {initials(name)}
          </span>
        ) : (
          <span className="sp-page-avatar">
            <Icon name="linkedin" size={17} />
          </span>
        )}
        <div className="sp-draft-who">
          <strong>{name}</strong>
          <span>{headline}</span>
        </div>
      </div>

      <ShotBox shot={shot} onRetake={onRetake} onRemove={onRemoveShot} onDrop={onDropShot} />

      <form className="sp-form" onSubmit={onSubmit} noValidate>
        <div className="sp-field">
          <label className="field-label" htmlFor="sp-note">
            <Icon name="note" size={13} /> Your note <span className="optional">optional</span>
          </label>
          <textarea
            id="sp-note"
            className="textarea"
            rows={2}
            placeholder="Why does this matter to you?"
            value={form.note}
            onChange={(event) => onUpdate('note', event.target.value)}
          />
        </div>

        <div className="sp-field">
          <label className="field-label" htmlFor="sp-comment">
            <Icon name="comment" size={13} /> Your comment or take <span className="optional">optional</span>
          </label>
          <textarea
            id="sp-comment"
            className="textarea"
            rows={2}
            placeholder="A reply, insight or idea to remember…"
            value={form.comment}
            onChange={(event) => onUpdate('comment', event.target.value)}
          />
        </div>

        <section className="sp-panel">
          <div className="sp-panel-title">
            <span>
              <Icon name="checkSquare" size={15} /> Task
            </span>
            <span className="optional">optional</span>
          </div>
          <input
            className="input"
            type="text"
            placeholder="e.g. Reply to Maya, draft an outline…"
            aria-label="Task title"
            value={form.taskTitle}
            onChange={(event) => onUpdate('taskTitle', event.target.value)}
          />
          <div className="sp-panel-row">
            <label className="field-label" htmlFor="sp-task-due">
              <Icon name="calendar" size={13} /> Due date
            </label>
            <input
              id="sp-task-due"
              className="input"
              type="date"
              value={form.taskDue}
              onChange={(event) => onUpdate('taskDue', event.target.value)}
            />
            {taskDueTs && <p className="field-hint">{formatDueDate(taskDueTs)}</p>}
          </div>
        </section>

        <section className="sp-panel">
          <div className="sp-panel-title">
            <span>
              <Icon name="bell" size={15} /> Reminder
            </span>
            <span className="optional">optional</span>
          </div>
          <input
            className="input"
            type="datetime-local"
            aria-label="Reminder date and time"
            value={form.reminderAt}
            onChange={(event) => onUpdate('reminderAt', event.target.value)}
          />
          <div className="sp-quick-dates">
            <button type="button" className="chip" onClick={() => onUpdate('reminderAt', toDatetimeLocal(tomorrowMorning()))}>
              Tomorrow, 9 AM
            </button>
            <button type="button" className="chip" onClick={() => onUpdate('reminderAt', toDatetimeLocal(nextMondayMorning()))}>
              Next Monday
            </button>
            {form.reminderAt && (
              <button type="button" className="chip" onClick={() => onUpdate('reminderAt', '')}>
                Clear
              </button>
            )}
          </div>
          {reminderTs && (
            <p className="field-hint sp-reminder-hint">
              <Icon name="bellRing" size={13} /> Chrome will notify you {formatDateTime(reminderTs).toLowerCase()}.
            </p>
          )}
        </section>

        <div className="sp-field">
          <label className="field-label" htmlFor="sp-tags">
            <Icon name="tag" size={13} /> Your tags <span className="optional">optional</span>
          </label>
          <input
            id="sp-tags"
            className="input"
            type="text"
            placeholder="e.g. Pricing, Q1 research, Competitors"
            value={form.tags}
            onChange={(event) => onUpdate('tags', event.target.value)}
          />
          <p className="field-hint">Separate with commas. Auto-tags are added from the post and screenshot text.</p>
        </div>

        <div className="sp-savebar">
          <button
            type="submit"
            className="btn btn-primary btn-lg btn-block"
            disabled={saving || shot.status === 'capturing'}
          >
            {saving ? (
              <>
                <span className="spinner" /> Saving…
              </>
            ) : shot.status === 'capturing' ? (
              <>
                <span className="spinner" /> Capturing screenshot…
              </>
            ) : (
              <>
                <Icon name="bookmarkFill" size={16} /> Save to vault
              </>
            )}
          </button>
          <p className="sp-savebar-note">
            <Icon name="lock" size={12} /> Stored on this device. OCR runs locally.
          </p>
        </div>
      </form>
    </div>
  );
}

interface ShotBoxProps {
  shot: ShotState;
  onRetake: () => void;
  onRemove: () => void;
  onDrop: () => void;
}

function ShotBox({ shot, onRetake, onRemove, onDrop }: ShotBoxProps) {
  if (shot.status === 'capturing') {
    return (
      <div className="sp-shot sp-shot--loading" aria-busy="true">
        <div className="sp-shot-shimmer" />
        <div className="sp-shot-loading-inner">
          <span className="sp-shot-icon">
            <Icon name="camera" size={20} />
          </span>
          <strong>Capturing this post…</strong>
          <span>Cropping it from the visible tab. Hold tight.</span>
        </div>
      </div>
    );
  }
  if (shot.status === 'ready') {
    return (
      <div className="sp-shot sp-shot--ready">
        <img src={shot.previewUrl} alt="Screenshot of the selected post" />
        <div className="sp-shot-bar">
          <span>
            <Icon name="camera" size={13} /> Screenshot attached
          </span>
          <div className="sp-shot-actions">
            <button type="button" onClick={onRetake} title="Retake screenshot" aria-label="Retake screenshot">
              <Icon name="refresh" size={14} />
            </button>
            <button type="button" onClick={onRemove} title="Remove screenshot" aria-label="Remove screenshot">
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (shot.status === 'error') {
    return (
      <div className="sp-shot sp-shot--error" role="alert">
        <div className="sp-shot-error-head">
          <span className="sp-shot-icon sp-shot-icon--warn">
            <Icon name="alert" size={18} />
          </span>
          <div>
            <strong>Screenshot unavailable</strong>
            <p>{shot.error}</p>
          </div>
        </div>
        <div className="sp-shot-error-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetake}>
            <Icon name="refresh" size={13} /> Try again
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onDrop}>
            Save without screenshot
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="sp-shot sp-shot--empty">
      <span className="sp-shot-icon">
        <Icon name="image" size={18} />
      </span>
      <div>
        <strong>No screenshot attached</strong>
        <span>You can add one before saving.</span>
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onRetake}>
        <Icon name="camera" size={13} /> Add
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Saved view
// ---------------------------------------------------------------------------

interface SavedViewProps {
  item: SavedItem;
  notice: string | null;
  onOpenDashboard: () => void;
  onSaveAnother: () => void;
  onRetry: () => void;
}

function SavedView({ item, notice, onOpenDashboard, onSaveAnother, onRetry }: SavedViewProps) {
  const processing = isProcessing(item);
  const entries = tagEntries(item);
  const tags = effectiveTags(item);
  const ocrBusy = item.hasScreenshot && (item.ocr.status === 'pending' || item.ocr.status === 'processing');
  const aiBusy = item.ai.status === 'processing';
  const processingLabel = ocrBusy ? 'Reading screenshot…' : aiBusy ? 'Asking AI for tags…' : 'Tagging…';
  const canRetry = item.ocr.status === 'error' || item.ai.status === 'error';
  const name = item.author.name;
  const isPost = item.kind === 'post';

  return (
    <div className="sp-saved">
      <div className="sp-success-mark">
        <Icon name="check" size={22} strokeWidth={2.4} />
      </div>
      <h1 className="serif sp-title">Saved to your vault.</h1>
      <p className="sp-sub">
        {item.hasScreenshot ? 'Screenshot and notes are stored on this device.' : 'Bookmark stored on this device.'} Open the dashboard to search or edit it anytime.
      </p>

      {notice && (
        <div className="sp-notice">
          <Icon name="alert" size={15} /> {notice}
        </div>
      )}

      <div className="sp-saved-card">
        <div className="sp-draft">
          {isPost ? (
            <span className="avatar" style={{ width: 34, height: 34, fontSize: 11.5, background: avatarGradient(name) }}>
              {initials(name)}
            </span>
          ) : (
            <span className="sp-page-avatar">
              <Icon name="linkedin" size={16} />
            </span>
          )}
          <div className="sp-draft-who">
            <strong>{name}</strong>
            <span>{isPost ? item.author.headline || 'LinkedIn' : item.pageTitle}</span>
          </div>
          {item.hasScreenshot && (
            <span className="pill pill-emerald">
              <Icon name="camera" size={11} /> Captured
            </span>
          )}
        </div>
        <p className="sp-saved-snippet">{truncate(item.text || item.pageTitle || 'Saved LinkedIn item', 190)}</p>
        {(item.task?.title || item.reminderAt) && (
          <div className="sp-saved-meta">
            {item.task?.title && (
              <span>
                <Icon name="checkSquare" size={13} /> {truncate(item.task.title, 42)}
                {item.task.dueAt ? ` · ${formatDueDate(item.task.dueAt)}` : ''}
              </span>
            )}
            {item.reminderAt && (
              <span>
                <Icon name="bell" size={13} /> Reminder · {formatDateTime(item.reminderAt)}
                {item.reminderNotifiedAt ? ' · sent' : ''}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="sp-tags-block">
        <div className="sp-tags-head">
          <span className="sp-tags-title">
            <Icon name="sparkles" size={14} /> Tags
          </span>
          {processing && (
            <span className="sp-processing">
              <span className="spinner" /> {processingLabel}
            </span>
          )}
        </div>

        {entries.length > 0 ? (
          <div className="sp-tag-list">
            {entries.map((entry) => (
              <TagPill key={entry.label.toLowerCase()} entry={entry} />
            ))}
          </div>
        ) : processing ? (
          <div className="sp-tag-skeletons" aria-hidden="true">
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton" />
          </div>
        ) : (
          <p className="sp-tags-empty">
            {canRetry ? 'No tags yet.' : 'No tags found yet — add your own in the dashboard.'}
          </p>
        )}

        {!processing && !canRetry && (
          <p className="sp-tags-footnote">
            {tags.length > 0 ? 'Auto-tagged on-device from the post and screenshot text.' : 'Tags are generated from the post, notes and screenshot text.'}
          </p>
        )}

        {item.ocr.status === 'error' && (
          <div className="sp-inline-warning">
            <Icon name="alert" size={14} />
            <span>Couldn’t read this screenshot. Tags use the post text only.</span>
            <button type="button" onClick={onRetry}>
              Retry
            </button>
          </div>
        )}

        {item.ai.status === 'error' && (
          <div className="sp-inline-warning">
            <Icon name="alert" size={14} />
            <span>AI enrichment failed{item.ai.error ? `: ${truncate(item.ai.error, 110)}` : '.'}</span>
            <button type="button" onClick={onRetry}>
              Retry
            </button>
          </div>
        )}

        {item.ocr.status === 'done' && item.ocr.text.trim() && (
          <details className="sp-ocr">
            <summary>
              <Icon name="eye" size={13} /> Text read from screenshot
              <span className="sp-ocr-conf">{item.ocr.confidence ? `${item.ocr.confidence}%` : ''}</span>
            </summary>
            <p>{truncate(item.ocr.text, 800)}</p>
          </details>
        )}

        {item.ai.status === 'done' && item.ai.summary && (
          <div className="sp-summary">
            <span className="sp-summary-label">
              <Icon name="wand" size={13} /> AI summary {item.ai.model ? `· ${item.ai.model}` : ''}
            </span>
            <p>{item.ai.summary}</p>
          </div>
        )}
      </div>

      <div className="sp-saved-actions">
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onOpenDashboard}>
          <Icon name="external" size={16} /> Open in dashboard
        </button>
        <button type="button" className="btn btn-secondary btn-lg btn-block" onClick={onSaveAnother}>
          <Icon name="plus" size={16} /> Save another post
        </button>
      </div>
    </div>
  );
}

function TagPill({ entry, onRemove }: { entry: TagEntry; onRemove?: () => void }) {
  const cls = entry.source === 'manual' ? 'tag-manual' : entry.source === 'ai' ? 'tag-ai' : entry.source === 'ocr' ? 'tag-ocr' : 'tag-auto';
  return (
    <span className={`tag ${cls}`}>
      {entry.source !== 'manual' && <Icon name={entry.source === 'ai' ? 'wand' : 'sparkles'} size={11} />}
      <span className="tag-label">{entry.label}</span>
      {onRemove && (
        <button type="button" className="tag-remove" onClick={onRemove} aria-label={`Remove tag ${entry.label}`}>
          <Icon name="x" size={10} strokeWidth={2.4} />
        </button>
      )}
    </span>
  );
}
