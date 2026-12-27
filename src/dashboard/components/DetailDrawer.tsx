import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../../ui/Icon';
import { assignedCategories, SAVED_CATEGORIES, setCategoryAssignment } from '../../lib/categories';
import { applyItemEdits, addTagToItem, removeTagFromItem } from '../../lib/items';
import { tagEntries, normalizeTag } from '../../lib/tags';
import type { SavedCategory, SavedItem, Task } from '../../lib/types';
import {
  avatarGradient,
  formatBytes,
  formatDateTime,
  formatDueDate,
  formatRelativeTime,
  fromDateInput,
  fromDatetimeLocal,
  initials,
  linkedInActivityUrn,
  nextMondayMorning,
  normalizeManualSourceUrl,
  sourceUrlForItem,
  toDateInput,
  toDatetimeLocal,
  tomorrowMorning,
} from '../../lib/utils';
import { attachUploadedScreenshot, persistItem, setReminder, setTaskDone, snoozeReminder } from '../actions';
import { useScreenshotUrl } from '../useScreenshot';
import { TagPill } from './TagPill';
import type { LightboxState, Toast } from './Overlays';

interface DetailDrawerProps {
  item: SavedItem;
  aiEnabled: boolean;
  onClose: () => void;
  onRegisterClose: (fn: (() => void) | null) => void;
  onUpdated: (item: SavedItem) => void;
  onDelete: (item: SavedItem) => void;
  onOpenLightbox: (state: LightboxState) => void;
  onOpenTag: (tag: string) => void;
  onToast: (message: string, kind?: Toast['kind']) => void;
  onOpenSettings: () => void;
  onRetry: (item: SavedItem) => void;
}

interface Draft {
  note: string;
  comment: string;
  url: string;
  taskTitle: string;
  taskDue: string;
  reminderAt: string;
}

function makeDraft(item: SavedItem): Draft {
  return {
    note: item.note,
    comment: item.comment,
    url: item.url ?? '',
    taskTitle: item.task?.title ?? '',
    taskDue: toDateInput(item.task?.dueAt),
    reminderAt: toDatetimeLocal(item.reminderAt),
  };
}

function buildTask(item: SavedItem, draft: Draft): Task | undefined {
  const title = draft.taskTitle.trim();
  if (!title) return undefined;
  return {
    title,
    dueAt: fromDateInput(draft.taskDue),
    done: item.task?.done ?? false,
    completedAt: item.task?.done ? (item.task.completedAt ?? null) : null,
  };
}

function draftDiffers(draft: Draft, item: SavedItem): boolean {
  const nextTask = buildTask(item, draft);
  return (
    draft.note.trim() !== item.note.trim() ||
    draft.comment.trim() !== item.comment.trim() ||
    draft.url.trim() !== (item.url ?? '').trim() ||
    (nextTask?.title ?? null) !== (item.task?.title ?? null) ||
    (nextTask?.dueAt ?? null) !== (item.task?.dueAt ?? null) ||
    (fromDatetimeLocal(draft.reminderAt) ?? null) !== (item.reminderAt ?? null)
  );
}

export function DetailDrawer(props: DetailDrawerProps) {
  const { item, aiEnabled, onClose, onRegisterClose, onUpdated, onDelete, onOpenLightbox, onOpenTag, onToast, onOpenSettings, onRetry } = props;
  const [draft, setDraft] = useState<Draft>(() => makeDraft(item));
  const [tagInput, setTagInput] = useState('');
  const [tagBusy, setTagBusy] = useState(false);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const shot = useScreenshotUrl(item.id, item.hasScreenshot);
  const shotUrl = shot.url;
  const itemUrl = sourceUrlForItem(item);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const lastIdRef = useRef(item.id);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const previousShotRef = useRef(item.hasScreenshot);

  const dirty = draftDiffers(draft, item);
  dirtyRef.current = dirty;

  // Re-sync the draft when the selected item changes, or when the item is updated
  // externally (OCR/AI) while the user has no unsaved edits.
  useEffect(() => {
    if (lastIdRef.current !== item.id) {
      lastIdRef.current = item.id;
      setDraft(makeDraft(item));
      setTagInput('');
      scrollRef.current?.scrollTo({ top: 0 });
      return;
    }
    if (!dirtyRef.current) setDraft(makeDraft(item));
  }, [item]);

  useEffect(() => {
    if (previousShotRef.current !== item.hasScreenshot) {
      previousShotRef.current = item.hasScreenshot;
      if (item.hasScreenshot) scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [item.hasScreenshot]);

  const commitDraft = useCallback(
    async (silent: boolean): Promise<void> => {
      const nextTask = buildTask(item, draft);
      const rawUrl = draft.url.trim();
      const nextUrl = normalizeManualSourceUrl(rawUrl);
      if (rawUrl && !nextUrl) {
        onToast('Enter a valid http(s) source URL.', 'error');
        return;
      }
      const urlChanged = nextUrl !== (item.url ?? '').trim();
      let updated = applyItemEdits(item, {
        note: draft.note.trim(),
        comment: draft.comment.trim(),
        task: nextTask,
        ...(urlChanged ? { url: nextUrl, postUrn: nextUrl ? (linkedInActivityUrn(nextUrl) ?? undefined) : undefined } : {}),
      });
      const nextReminder = fromDatetimeLocal(draft.reminderAt);
      if ((nextReminder ?? null) !== (item.reminderAt ?? null)) {
        updated = setReminder(updated, nextReminder);
      }
      if (
        updated.note === item.note &&
        updated.comment === item.comment &&
        (updated.url ?? '') === (item.url ?? '') &&
        (updated.postUrn ?? undefined) === (item.postUrn ?? undefined) &&
        (updated.task?.title ?? null) === (item.task?.title ?? null) &&
        (updated.task?.dueAt ?? null) === (item.task?.dueAt ?? null) &&
        (updated.reminderAt ?? null) === (item.reminderAt ?? null)
      ) {
        return;
      }
      savingRef.current = true;
      setSaving(true);
      try {
        const persisted = await persistItem(updated);
        dirtyRef.current = false;
        onUpdated(persisted);
        if (!silent) {
          setDraft(makeDraft(persisted));
          onToast('Changes saved.', 'success');
        }
      } catch (error) {
        onToast(`Couldn’t save changes: ${error instanceof Error ? error.message : String(error)}`, 'error');
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [draft, item, onToast, onUpdated],
  );

  const commitRef = useRef(commitDraft);
  commitRef.current = commitDraft;
  const dirtyNowRef = useRef(dirty);
  dirtyNowRef.current = dirty;

  const handleClose = useCallback(() => {
    if (dirtyNowRef.current && !savingRef.current) void commitRef.current(true);
    onClose();
  }, [onClose]);

  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;
  useEffect(() => {
    const fn = () => handleCloseRef.current();
    onRegisterClose(fn);
    return () => onRegisterClose(null);
  }, [onRegisterClose]);

  // ----- Tag editing -------------------------------------------------------

  const applyTagChange = useCallback(
    async (mutator: (current: SavedItem) => SavedItem, successMessage?: string) => {
      const current = props.item;
      const mutated = mutator(current);
      if (mutated === current) return;
      setTagBusy(true);
      try {
        const persisted = await persistItem(mutated);
        onUpdated(persisted);
        if (successMessage) onToast(successMessage, 'success');
      } catch (error) {
        onToast(`Couldn’t update tags: ${error instanceof Error ? error.message : String(error)}`, 'error');
      } finally {
        setTagBusy(false);
      }
    },
    [onToast, onUpdated, props.item],
  );

  const submitTagInput = useCallback(() => {
    const parts = tagInput
      .split(',')
      .map((part) => normalizeTag(part))
      .filter(Boolean);
    if (parts.length === 0) {
      setTagInput('');
      return;
    }
    const existing = new Set(tagEntries(item).map((entry) => entry.label.toLowerCase()));
    const fresh = parts.filter((part) => !existing.has(part.toLowerCase()));
    setTagInput('');
    if (fresh.length === 0) {
      onToast('That tag is already on this item.', 'info');
      return;
    }
    void applyTagChange((current) => fresh.reduce((acc, tag) => addTagToItem(acc, tag), current), fresh.length === 1 ? `Tagged “${fresh[0]}”.` : `Added ${fresh.length} tags.`);
  }, [applyTagChange, item, onToast, tagInput]);

  const handleRemoveTag = useCallback(
    (label: string) => {
      void applyTagChange((current) => removeTagFromItem(current, label));
    },
    [applyTagChange],
  );

  const handleCategoryChange = useCallback(
    async (category: SavedCategory, assigned: boolean) => {
      const updated = setCategoryAssignment(item, category, assigned);
      onUpdated(updated);
      setCategoryBusy(true);
      try {
        const persisted = await persistItem(updated);
        onUpdated(persisted);
      } catch (error) {
        onUpdated(item);
        onToast(`Couldn’t update categories: ${error instanceof Error ? error.message : String(error)}`, 'error');
      } finally {
        setCategoryBusy(false);
      }
    },
    [item, onToast, onUpdated],
  );

  // ----- Immediate actions -------------------------------------------------

  const handleToggleDone = useCallback(async () => {
    if (!item.task || savingRef.current) return;
    try {
      const persisted = await persistItem(setTaskDone(item, !item.task.done));
      onUpdated(persisted);
    } catch (error) {
      onToast(`Couldn’t update the task: ${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  }, [item, onToast, onUpdated]);

  const handleSnooze = useCallback(async () => {
    if (!item.reminderAt) return;
    const target = Math.max(Date.now(), item.reminderAt) + 86_400_000;
    const persisted = await persistItem(snoozeReminder(item, target));
    onUpdated(persisted);
    setDraft((current) => ({ ...current, reminderAt: toDatetimeLocal(target) }));
    onToast(`Snoozed to ${formatDateTime(target)}.`, 'success');
  }, [item, onToast, onUpdated]);

  const handleFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        onToast('Pick an image file (PNG, JPEG or WebP).', 'error');
        return;
      }
      setUploading(true);
      try {
        const persisted = await attachUploadedScreenshot(item, file);
        onUpdated(persisted);
        onToast('Screenshot attached. Reading its text on this device…', 'success');
      } catch (error) {
        onToast(`Couldn’t attach that image: ${error instanceof Error ? error.message : String(error)}`, 'error');
      } finally {
        setUploading(false);
      }
    },
    [item, onToast, onUpdated],
  );

  // ----- Derived -----------------------------------------------------------

  const entries = useMemo(() => tagEntries(item), [item]);
  const reminderTs = fromDatetimeLocal(draft.reminderAt);
  const taskDueTs = fromDateInput(draft.taskDue);
  const screenshotMissing = item.hasScreenshot && shot.status === 'missing';
  const ocrBusy = item.hasScreenshot && !screenshotMissing && (item.ocr.status === 'pending' || item.ocr.status === 'processing');
  const ocrDone = item.hasScreenshot && item.ocr.status === 'done';
  const isArticle = item.kind !== 'post';
  const title = isArticle ? item.pageTitle || item.author.name : item.author.name;
  const subtitle = isArticle ? (item.author.name !== title ? item.author.name : item.author.headline || 'LinkedIn') : item.author.headline || 'LinkedIn';
  const hasTask = Boolean(draft.taskTitle.trim());
  const reminderChanged = (reminderTs ?? null) !== (item.reminderAt ?? null);

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <div className="drawer-layer">
      <div className="drawer-scrim" onClick={handleClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`Saved item from ${item.author.name}`}>
        <header className="drawer-head">
          <div className="drawer-head-top">
            <span className="drawer-kind">
              <Icon name={isArticle ? 'note' : 'linkedin'} size={12} />
              {isArticle ? 'Saved article' : 'Saved post'}
              <span className="drawer-kind-dot">·</span>
              <span title={new Date(item.savedAt).toLocaleString()}>Saved {formatRelativeTime(item.savedAt).toLowerCase()}</span>
              {item.isDemo && <span className="pill pill-neutral drawer-demo">Demo</span>}
            </span>
            <div className="drawer-head-buttons">
              {itemUrl && (
                <a className="btn btn-primary btn-sm drawer-original" href={itemUrl} target="_blank" rel="noreferrer" title="Open original post on LinkedIn">
                  <Icon name="external" size={13} /> Open original post
                </a>
              )}
              <button type="button" className="icon-btn" onClick={handleClose} aria-label="Close details" title="Close">
                <Icon name="x" size={20} />
              </button>
            </div>
          </div>
          <div className="drawer-identity">
            {isArticle ? (
              <span className="drawer-page-avatar">
                <Icon name="note" size={20} />
              </span>
            ) : (
              <span className="avatar" style={{ width: 46, height: 46, fontSize: 15, background: avatarGradient(item.author.name) }}>
                {initials(item.author.name)}
              </span>
            )}
            <div className="drawer-identity-who">
              <h2 className="serif drawer-title">{title}</h2>
              <p className="drawer-subtitle">{subtitle}</p>
            </div>
          </div>
        </header>

        <div className="drawer-body" ref={scrollRef}>
          {/* Screenshot ---------------------------------------------------- */}
          <section className="drawer-section">
            {item.hasScreenshot ? (
              <>
                <div className="drawer-shot">
                  {shotUrl ? (
                    <button
                      type="button"
                      className="drawer-shot-btn"
                      onClick={() =>
                        onOpenLightbox({
                          url: shotUrl,
                          caption: isArticle ? title : `${item.author.name} on LinkedIn`,
                          subtitle: item.screenshot ? `${item.screenshot.width}×${item.screenshot.height} · ${formatBytes(item.screenshot.bytes)}` : undefined,
                          itemUrl,
                        })
                      }
                      aria-label="View screenshot full size"
                    >
                      <img src={shotUrl} alt={`Screenshot of ${title}`} />
                      <span className="drawer-shot-zoom">
                        <Icon name="eye" size={14} /> View full size
                      </span>
                    </button>
                  ) : screenshotMissing ? (
                    <div className="drawer-shot-missing" role="status">
                      <span className="drawer-shot-missing-icon">
                        <Icon name="image" size={20} />
                      </span>
                      <div>
                        <strong>Screenshot unavailable</strong>
                        <p>The screenshot image is missing from local storage. The post text and links are still saved.</p>
                      </div>
                      <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(event) => void handleFile(event)} tabIndex={-1} />
                      <button type="button" className="btn btn-secondary btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                        {uploading ? <span className="spinner" /> : <Icon name="upload" size={13} />} {uploading ? 'Adding…' : 'Add image'}
                      </button>
                    </div>
                  ) : (
                    <div className="drawer-shot-loading skeleton" aria-hidden="true" />
                  )}
                </div>
                {item.screenshot && (
                  <p className="drawer-shot-meta">
                    <Icon name="camera" size={12} /> {item.screenshot.width}×{item.screenshot.height} · {formatBytes(item.screenshot.bytes)} · captured{' '}
                    {formatRelativeTime(item.screenshot.capturedAt).toLowerCase()}
                  </p>
                )}
              </>
            ) : (
              <div className="drawer-noshot">
                <span className="drawer-noshot-icon">
                  <Icon name="image" size={20} />
                </span>
                <div>
                  <strong>No screenshot for this item</strong>
                  <p>Attach an image from your computer and PostVault will read its text and tag it automatically.</p>
                </div>
                <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(event) => void handleFile(event)} tabIndex={-1} />
                <button type="button" className="btn btn-secondary btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  {uploading ? <span className="spinner" /> : <Icon name="upload" size={13} />} {uploading ? 'Adding…' : 'Add image'}
                </button>
              </div>
            )}

            {item.hasScreenshot && (
              <div className="ocr-panel">
                <div className="panel-head">
                  <span className="panel-title">
                    <Icon name="cpu" size={14} /> Text in this screenshot
                  </span>
                  {ocrDone && (
                    <span className="ocr-badges">
                      {typeof item.ocr.confidence === 'number' && <span className="pill pill-emerald">{item.ocr.confidence}% confidence</span>}
                      <span className="pill pill-neutral">On-device OCR</span>
                    </span>
                  )}
                </div>
                {screenshotMissing && (
                  <p className="panel-empty">The screenshot file is missing from local storage, so its text cannot be read. Attach a replacement image above.</p>
                )}
                {ocrBusy && (
                  <p className="panel-loading">
                    <span className="spinner" /> Reading the screenshot on this device — tags update when it finishes.
                  </p>
                )}
                {ocrDone && item.ocr.text.trim() && (
                  <div className="ocr-text">
                    {item.ocr.text
                      .split('\n')
                      .filter((line) => line.trim())
                      .map((line, index) => (
                        <p key={index}>{line}</p>
                      ))}
                  </div>
                )}
                {ocrDone && !item.ocr.text.trim() && <p className="panel-empty">No readable text was found in this screenshot. Auto-tags use the post text instead.</p>}
                {item.ocr.status === 'error' && (
                  <div className="panel-error">
                    <Icon name="alert" size={15} />
                    <div>
                      <strong>Couldn’t read this screenshot</strong>
                      <p>{item.ocr.error || 'On-device OCR failed for this image.'}</p>
                    </div>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRetry(item)}>
                      <Icon name="refresh" size={13} /> Retry
                    </button>
                  </div>
                )}
                {ocrDone && item.ocr.engine && (
                  <p className="ocr-engine">
                    {item.ocr.engine}
                    {item.ocr.processedAt ? ` · ${formatRelativeTime(item.ocr.processedAt).toLowerCase()}` : ''}
                  </p>
                )}
              </div>
            )}

            {isArticle && item.text.trim() && (
              <div className="drawer-article-text">
                <span className="panel-title">
                  <Icon name="note" size={14} /> Page description
                </span>
                <p>{item.text}</p>
              </div>
            )}
            {!isArticle && item.text.trim() && (
              <div className="drawer-article-text drawer-post-text">
                <span className="panel-title">
                  <Icon name="note" size={14} /> Post text
                </span>
                <p>{item.text}</p>
              </div>
            )}
            {!!item.links?.length && (
              <div className="drawer-outbound-links">
                <span className="panel-title">
                  <Icon name="link" size={14} /> Links in this post
                </span>
                <ul>
                  {item.links.map((link) => (
                    <li key={link}>
                      <a href={link} target="_blank" rel="noreferrer" title={link}>
                        {link}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Notes --------------------------------------------------------- */}
          <section className="drawer-section">
            <label className="field-label" htmlFor="drawer-note">
              <Icon name="note" size={13} /> Your note
            </label>
            <textarea
              id="drawer-note"
              className="textarea drawer-textarea"
              rows={3}
              placeholder="Why did you save this? What do you want to remember or do with it?"
              value={draft.note}
              onChange={(event) => update('note', event.target.value)}
            />
            <label className="field-label drawer-label-gap" htmlFor="drawer-comment">
              <Icon name="comment" size={13} /> Your comment or take
            </label>
            <textarea
              id="drawer-comment"
              className="textarea drawer-textarea"
              rows={2}
              placeholder="A reply, insight or angle to remember…"
              value={draft.comment}
              onChange={(event) => update('comment', event.target.value)}
            />
            <label className="field-label drawer-label-gap" htmlFor="drawer-url">
              <Icon name="link" size={13} /> Source URL
            </label>
            <input
              id="drawer-url"
              className="input"
              type="url"
              inputMode="url"
              placeholder="https://www.linkedin.com/posts/…"
              value={draft.url}
              onChange={(event) => update('url', event.target.value)}
            />
            {itemUrl && (
              <a
                className="drawer-source-link"
                href={itemUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12, wordBreak: 'break-all' }}
              >
                <Icon name="external" size={12} /> {itemUrl}
              </a>
            )}
          </section>

          {/* Categories ---------------------------------------------------- */}
          <section className="drawer-section drawer-categories" aria-labelledby="drawer-categories-label">
            <div className="panel-head">
              <span id="drawer-categories-label" className="field-label" style={{ marginBottom: 0 }}>
                <Icon name="layers" size={13} /> Categories
              </span>
              <span className="panel-hint">Suggested locally from the post and its links</span>
            </div>
            <div className="category-options">
              {SAVED_CATEGORIES.map((category) => (
                <label key={category} className="category-option">
                  <input
                    type="checkbox"
                    checked={assignedCategories(item).includes(category)}
                    disabled={categoryBusy}
                    onChange={(event) => void handleCategoryChange(category, event.target.checked)}
                  />
                  <span>{category}</span>
                </label>
              ))}
            </div>
            <p className="field-hint">Your category choices stay saved when automatic suggestions refresh. Action/Task does not create an app task.</p>
          </section>

          {/* Tags ---------------------------------------------------------- */}
          <section className="drawer-section">
            <div className="panel-head">
              <span className="field-label" style={{ marginBottom: 0 }}>
                <Icon name="tag" size={13} /> Tags
              </span>
              <span className="panel-hint">Auto tags refresh as your note and screenshot text change</span>
            </div>
            <div className="drawer-tags">
              {entries.length === 0 && <span className="drawer-tags-empty">No tags yet — add one below or wait for auto-tagging.</span>}
              {entries.map((entry) => (
                <TagPill key={entry.label.toLowerCase()} entry={entry} onRemove={tagBusy ? undefined : () => handleRemoveTag(entry.label)} />
              ))}
            </div>
            <div className="tag-add">
              <Icon name="plus" size={15} />
              <input
                type="text"
                className="tag-add-input"
                placeholder="Add a tag and press Enter (comma separates several)"
                value={tagInput}
                disabled={tagBusy}
                onChange={(event) => setTagInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ',') {
                    event.preventDefault();
                    submitTagInput();
                  }
                }}
                aria-label="Add a tag"
              />
              <button type="button" className="btn btn-soft btn-sm" onClick={submitTagInput} disabled={tagBusy || !tagInput.trim()}>
                {tagBusy ? <span className="spinner" /> : 'Add'}
              </button>
            </div>
          </section>

          {/* Task ---------------------------------------------------------- */}
          <section className="drawer-section drawer-panel">
            <div className="panel-head">
              <span className="panel-title">
                <Icon name="checkSquare" size={15} /> Task
              </span>
              {hasTask && item.task && (
                <button
                  type="button"
                  className={`task-toggle${item.task.done ? ' is-done' : ''}`}
                  onClick={() => void handleToggleDone()}
                  aria-pressed={item.task.done}
                >
                  <span className={`task-check${item.task.done ? ' is-done' : ''}`}>{item.task.done && <Icon name="check" size={11} strokeWidth={3} />}</span>
                  {item.task.done ? 'Done' : 'Mark done'}
                </button>
              )}
            </div>
            <input
              type="text"
              className="input"
              placeholder="Add a follow-up task (e.g. Reply with my take, Draft an outline…)"
              value={draft.taskTitle}
              onChange={(event) => update('taskTitle', event.target.value)}
              aria-label="Task title"
            />
            {hasTask && (
              <div className="drawer-task-row">
                <div className="drawer-field-grow">
                  <label className="field-label" htmlFor="drawer-task-due">
                    <Icon name="calendar" size={13} /> Due date
                  </label>
                  <input id="drawer-task-due" type="date" className="input" value={draft.taskDue} onChange={(event) => update('taskDue', event.target.value)} />
                </div>
                <div className="drawer-task-quick">
                  <span className="field-label">Quick set</span>
                  <div className="drawer-quick-row">
                    <button
                      type="button"
                      className="chip"
                      onClick={() => update('taskDue', toDateInput(Date.now()))}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 1);
                        update('taskDue', toDateInput(d.getTime()));
                      }}
                    >
                      Tomorrow
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 7);
                        update('taskDue', toDateInput(d.getTime()));
                      }}
                    >
                      In a week
                    </button>
                  </div>
                </div>
              </div>
            )}
            {hasTask && taskDueTs && <p className="field-hint">{formatDueDate(taskDueTs)}</p>}
            {item.task?.done && (
              <p className="field-hint drawer-done-hint">
                <Icon name="check" size={12} /> Completed{item.task.completedAt ? ` ${formatRelativeTime(item.task.completedAt).toLowerCase()}` : ''}. Clear the title to remove the task.
              </p>
            )}
          </section>

          {/* Reminder ------------------------------------------------------ */}
          <section className="drawer-section drawer-panel">
            <div className="panel-head">
              <span className="panel-title">
                <Icon name="bell" size={15} /> Reminder
              </span>
              {item.reminderAt && !reminderChanged && (
                <span className="panel-hint">
                  {item.reminderNotifiedAt ? `Sent ${formatDateTime(item.reminderAt)}` : item.reminderAt <= Date.now() ? `Passed ${formatDateTime(item.reminderAt)}` : `Scheduled · ${formatRelativeTime(item.reminderAt)}`.replace('Just now', 'now')}
                </span>
              )}
            </div>
            <div className="drawer-reminder-row">
              <input
                type="datetime-local"
                className="input"
                value={draft.reminderAt}
                onChange={(event) => update('reminderAt', event.target.value)}
                aria-label="Reminder date and time"
              />
              {draft.reminderAt && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => update('reminderAt', '')}>
                  Clear
                </button>
              )}
            </div>
            <div className="drawer-quick-row drawer-reminder-chips">
              <button type="button" className="chip" onClick={() => update('reminderAt', toDatetimeLocal(tomorrowMorning()))}>
                Tomorrow, 9 AM
              </button>
              <button type="button" className="chip" onClick={() => update('reminderAt', toDatetimeLocal(nextMondayMorning()))}>
                Next Monday, 9 AM
              </button>
              {item.reminderAt && (
                <button type="button" className="chip" onClick={() => void handleSnooze()} title="Move this reminder 24 hours later">
                  <Icon name="clock" size={12} /> Snooze 1 day
                </button>
              )}
            </div>
            {reminderChanged && reminderTs && (
              <p className="field-hint drawer-reminder-hint">
                <Icon name="bellRing" size={13} /> Save to schedule a Chrome notification for {formatDateTime(reminderTs).toLowerCase()}.
              </p>
            )}
            {reminderChanged && !reminderTs && (
              <p className="field-hint">
                <Icon name="bell" size={13} /> Save to remove this reminder.
              </p>
            )}
            {!draft.reminderAt && !item.reminderAt && <p className="field-hint">Chrome notifies you even if PostVault is closed. Requires notifications to be allowed for Chrome.</p>}
          </section>

          {/* AI ------------------------------------------------------------ */}
          <section className="drawer-section drawer-panel drawer-panel--ai">
            <div className="panel-head">
              <span className="panel-title">
                <Icon name="wand" size={15} /> AI summary &amp; tags
              </span>
              {item.ai.status === 'done' && item.ai.model && <span className="pill pill-violet">{item.ai.model}</span>}
            </div>
            {item.ai.status === 'done' && item.ai.summary && (
              <p className="ai-summary">{item.ai.summary}</p>
            )}
            {item.ai.status === 'processing' && (
              <p className="panel-loading">
                <span className="spinner" /> Asking the model for a summary and tags…
              </p>
            )}
            {item.ai.status === 'error' && (
              <div className="panel-error">
                <Icon name="alert" size={15} />
                <div>
                  <strong>AI enrichment failed</strong>
                  <p>{item.ai.error || 'The request did not complete.'}</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRetry(item)}>
                  <Icon name="refresh" size={13} /> Retry
                </button>
              </div>
            )}
            {item.ai.status === 'done' && !item.ai.summary && <p className="panel-empty">The model returned tags but no summary for this item.</p>}
            {item.ai.status === 'done' && (
              <p className="ocr-engine">
                {item.aiTags.length > 0 ? `${item.aiTags.length} AI ${item.aiTags.length === 1 ? 'tag' : 'tags'} added above. ` : ''}
                Sent to your configured endpoint only; everything else stays on this device.
                {item.ai.processedAt ? ` · ${formatRelativeTime(item.ai.processedAt).toLowerCase()}` : ''}
              </p>
            )}
            {!aiEnabled && (
              <div className="ai-off">
                <p>
                  <Icon name="lock" size={13} /> AI enrichment is off. PostVault uses on-device tags only unless you connect an OpenAI-compatible endpoint.
                </p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
                  Open settings
                </button>
              </div>
            )}
            {aiEnabled && (item.ai.status === 'idle' || item.ai.status === 'disabled') && (
              <div className="ai-off">
                <p>No AI summary for this item yet.</p>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => onRetry(item)}>
                  <Icon name="wand" size={13} /> Summarize &amp; tag
                </button>
              </div>
            )}
            {aiEnabled && item.ai.status === 'error' && (
              <p className="ocr-engine">Check your endpoint, model name and API key in Settings, then retry.</p>
            )}
          </section>

          <footer className="drawer-meta">
            <span>
              <Icon name="clock" size={12} /> Saved {formatDateTime(item.savedAt)}
            </span>
            <span>
              <Icon name="link" size={12} />{' '}
              {itemUrl ? (
                <a href={itemUrl} target="_blank" rel="noreferrer" title={itemUrl}>
                  {itemUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 58)}
                </a>
              ) : (
                'Source URL unavailable'
              )}
            </span>
          </footer>
          <div className="drawer-danger">
            <button type="button" className="btn btn-danger btn-sm" onClick={() => onDelete(item)}>
              <Icon name="trash" size={13} /> Delete this item
            </button>
          </div>
          <div style={{ height: 24 }} />
        </div>

        {dirty && (
          <div className="drawer-savebar" role="region" aria-label="Unsaved changes">
            <span className="drawer-unsaved">
              <span className="drawer-unsaved-dot" /> Unsaved changes
            </span>
            <div className="drawer-savebar-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(makeDraft(item))} disabled={saving}>
                Discard
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void commitDraft(false)} disabled={saving}>
                {saving ? <span className="spinner" /> : <Icon name="check" size={15} />} Save changes
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
