import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../../ui/Icon';
import { backupFileName, buildBackup, importBackupText } from '../../lib/backup';
import { clearAllData } from '../../lib/db';
import { seedDemoData } from '../../lib/demo';
import {
  authenticateGoogleDrive,
  getDriveRedirectUri,
  restoreLibraryFromGoogleDrive,
  syncLibraryToGoogleDrive,
} from '../../lib/gdrive';
import { sendMessage } from '../../lib/messages';
import { getSettings, originPatternForUrl, saveSettings } from '../../lib/settings';
import { DEFAULT_SETTINGS, type SavedItem, type Settings } from '../../lib/types';
import { formatBytes } from '../../lib/utils';
import { getAppVersion } from '../../lib/version';
import type { ConfirmRequest, Toast } from './Overlays';

interface SettingsModalProps {
  items: SavedItem[];
  onClose: () => void;
  onDataChanged: () => Promise<void>;
  onToast: (message: string, kind?: Toast['kind']) => void;
  onConfirm: (request: ConfirmRequest) => void;
}

type Busy = 'export' | 'import' | 'demo' | 'clear' | 'ai' | 'drive-sync' | 'drive-restore' | null;

function formatStorage(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsModal({ items, onClose, onDataChanged, onToast, onConfirm }: SettingsModalProps) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<Settings>(DEFAULT_SETTINGS);
  const [showKey, setShowKey] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void getSettings().then((value) => {
      setSettings(value);
      setSaved(value);
      setLoaded(true);
    });
  }, []);

  const refreshUsage = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((estimate) => setUsage(typeof estimate.usage === 'number' ? estimate.usage : null))
        .catch(() => setUsage(null));
    }
  }, []);

  useEffect(() => {
    refreshUsage();
  }, [refreshUsage, items.length]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
    setAiError(null);
  };

  const dirty =
    settings.aiEnabled !== saved.aiEnabled ||
    settings.aiBaseUrl.trim() !== saved.aiBaseUrl ||
    settings.aiApiKey.trim() !== saved.aiApiKey ||
    settings.aiModel.trim() !== saved.aiModel ||
    settings.aiVision !== saved.aiVision;

  const handleSaveAi = async () => {
    setAiError(null);
    const next: Settings = {
      aiEnabled: settings.aiEnabled,
      aiBaseUrl: settings.aiBaseUrl.trim().replace(/\/+$/, ''),
      aiApiKey: settings.aiApiKey.trim(),
      aiModel: settings.aiModel.trim(),
      aiVision: settings.aiVision,
    };
    if (next.aiEnabled) {
      const pattern = originPatternForUrl(next.aiBaseUrl);
      if (!pattern) {
        setAiError('Enter a valid http(s) base URL, for example https://api.openai.com/v1.');
        return;
      }
      if (!next.aiModel) {
        setAiError('Enter the model name your endpoint expects, for example gpt-4o-mini.');
        return;
      }
      if (!next.aiApiKey) {
        setAiError('Enter an API key for your endpoint.');
        return;
      }
      setBusy('ai');
      try {
        // Called straight from the click handler so Chrome treats it as a user gesture.
        const granted = await chrome.permissions.request({ origins: [pattern] });
        if (!granted) {
          setAiError(`Chrome blocked access to ${pattern}. Allow the permission prompt to let PostVault call this endpoint, then save again.`);
          return;
        }
      } catch (error) {
        setAiError(`Couldn’t request permission for ${pattern}: ${error instanceof Error ? error.message : String(error)}`);
        return;
      } finally {
        setBusy(null);
      }
    }
    try {
      setBusy('ai');
      const persisted = await saveSettings(next);
      setSettings(persisted);
      setSaved(persisted);
      onToast(
        persisted.aiEnabled
          ? 'AI enrichment is on. New saves are summarized automatically.'
          : 'AI enrichment is off. Everything stays on-device.',
        'success',
      );
    } catch (error) {
      setAiError(`Couldn’t save settings: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(null);
    }
  };

  const handleDriveSync = async () => {
    const clientId = (settings.driveClientId ?? '').trim();
    if (!clientId) {
      onToast('Enter your Google OAuth Client ID first.', 'error');
      return;
    }
    setBusy('drive-sync');
    try {
      await saveSettings({ ...settings, driveClientId: clientId });
      const token = await authenticateGoogleDrive(clientId);
      const res = await syncLibraryToGoogleDrive(token);
      const now = Date.now();
      const updated = { ...settings, driveClientId: clientId, driveLastSyncAt: now };
      await saveSettings(updated);
      setSettings(updated);
      setSaved(updated);
      onToast(
        `Synced ${res.itemsSynced} items to Drive/PostVault/ (${res.screenshotsUploaded} new screenshots, ${res.screenshotsSkipped} already uploaded).`,
        'success',
      );
    } catch (error) {
      onToast(`Google Drive sync failed: ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleDriveRestore = async () => {
    const clientId = (settings.driveClientId ?? '').trim();
    if (!clientId) {
      onToast('Enter your Google OAuth Client ID first.', 'error');
      return;
    }
    setBusy('drive-restore');
    try {
      await saveSettings({ ...settings, driveClientId: clientId });
      const token = await authenticateGoogleDrive(clientId);
      const res = await restoreLibraryFromGoogleDrive(token);
      await onDataChanged();
      onToast(`Restored ${res.itemsRestored} items and ${res.screenshotsRestored} screenshots from Google Drive.`, 'success');
    } catch (error) {
      onToast(`Google Drive restore failed: ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const driveRedirectUri = getDriveRedirectUri();

  const handleExport = async () => {
    setBusy('export');
    try {
      const backup = await buildBackup();
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = backupFileName();
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      const shots = Object.keys(backup.screenshots).length;
      onToast(`Exported ${backup.items.length} items and ${shots} screenshots to ${backupFileName()}.`, 'success');
    } catch (error) {
      onToast(`Export failed: ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy('import');
    try {
      const text = await file.text();
      const result = await importBackupText(text);
      await onDataChanged();
      void sendMessage({ type: 'RESCHEDULE_REMINDERS' });
      refreshUsage();
      onToast(`Imported ${result.items} ${result.items === 1 ? 'item' : 'items'} and ${result.screenshots} ${result.screenshots === 1 ? 'screenshot' : 'screenshots'}.`, 'success');
      onClose();
    } catch (error) {
      onToast(`Import failed: ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleDemo = async () => {
    setBusy('demo');
    try {
      const count = await seedDemoData();
      await onDataChanged();
      void sendMessage({ type: 'RESCHEDULE_REMINDERS' });
      onToast(`Added ${count} demo items with screenshots, OCR text, tasks and reminders. Search them from the library.`, 'success');
      onClose();
    } catch (error) {
      onToast(`Couldn’t add demo data: ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleClear = () => {
    onConfirm({
      title: 'Delete everything in PostVault?',
      message: `This permanently removes ${items.length} saved ${items.length === 1 ? 'item' : 'items'}, their screenshots, notes, tasks and reminders from this browser. Settings and your API key stay as they are.`,
      confirmLabel: 'Delete all data',
      danger: true,
      onConfirm: async () => {
        setBusy('clear');
        try {
          await clearAllData();
          await onDataChanged();
          void sendMessage({ type: 'RESCHEDULE_REMINDERS' });
          refreshUsage();
          onToast('All saved items and screenshots were deleted.', 'success');
        } catch (error) {
          onToast(`Couldn’t clear data: ${error instanceof Error ? error.message : String(error)}`, 'error');
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const shots = items.filter((item) => item.hasScreenshot).length;
  const ocrIndexed = items.filter((item) => item.ocr.status === 'done' && item.ocr.text.trim()).length;
  const reminderCount = items.filter((item) => item.reminderAt && !item.reminderNotifiedAt).length;

  return (
    <div
      className="overlay overlay--center settings-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && busy === null) onClose();
      }}
    >
      <div className="settings-card" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="settings-head">
          <div>
            <p className="eyebrow">Settings</p>
            <h1 id="settings-title" className="serif settings-title">
              Make PostVault yours.
            </h1>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings" title="Close">
            <Icon name="x" size={20} />
          </button>
        </header>

        <div className="settings-body">
          {/* AI enrichment ------------------------------------------------- */}
          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon settings-section-icon--violet">
                <Icon name="wand" size={18} />
              </span>
              <div>
                <h2 className="settings-section-title">AI enrichment</h2>
                <p className="settings-section-sub">
                  Optional summaries and extra tags from any OpenAI-compatible chat completions endpoint. Off by default — search, OCR and auto-tagging work fully without it.
                </p>
              </div>
              <button
                type="button"
                className={`switch${settings.aiEnabled ? ' on' : ''}`}
                role="switch"
                aria-checked={settings.aiEnabled}
                aria-label="Enable AI enrichment"
                onClick={() => update('aiEnabled', !settings.aiEnabled)}
              />
            </div>

            <div className={`settings-ai-fields${settings.aiEnabled ? '' : ' is-muted'}`}>
              <div className="settings-grid">
                <div>
                  <label className="field-label" htmlFor="ai-base-url">
                    Base URL
                  </label>
                  <input
                    id="ai-base-url"
                    type="url"
                    className="input"
                    placeholder="https://api.openai.com/v1"
                    value={settings.aiBaseUrl}
                    onChange={(event) => update('aiBaseUrl', event.target.value)}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={!loaded}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="ai-model">
                    Model
                  </label>
                  <input
                    id="ai-model"
                    type="text"
                    className="input"
                    placeholder="gpt-4o-mini"
                    value={settings.aiModel}
                    onChange={(event) => update('aiModel', event.target.value)}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={!loaded}
                  />
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor="ai-key">
                  API key
                </label>
                <div className="key-input">
                  <input
                    id="ai-key"
                    type={showKey ? 'text' : 'password'}
                    className="input"
                    placeholder="sk-…"
                    value={settings.aiApiKey}
                    onChange={(event) => update('aiApiKey', event.target.value)}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={!loaded}
                  />
                  <button type="button" className="icon-btn sm key-toggle" onClick={() => setShowKey((value) => !value)} aria-label={showKey ? 'Hide API key' : 'Show API key'} title={showKey ? 'Hide key' : 'Show key'}>
                    <Icon name="eye" size={15} />
                  </button>
                </div>
                <p className="field-hint">Stored only in this browser profile (chrome.storage.local). Never synced.</p>
              </div>
              <div className="settings-toggle-row">
                <div>
                  <strong>Use screenshots with vision models</strong>
                  <p>When on and a screenshot exists, it is sent along with the text so vision-capable models can read visual context.</p>
                </div>
                <button
                  type="button"
                  className={`switch${settings.aiVision ? ' on' : ''}`}
                  role="switch"
                  aria-checked={settings.aiVision}
                  aria-label="Send screenshots to vision models"
                  onClick={() => update('aiVision', !settings.aiVision)}
                />
              </div>
              <div className="settings-privacy-note">
                <Icon name="lock" size={14} />
                <p>
                  When enabled, the post text, your notes, task title and detected tags are sent to the base URL above using your key. Screenshots are only sent when the vision option is on. Nothing else leaves this device.
                </p>
              </div>
              {aiError && (
                <div className="settings-error" role="alert">
                  <Icon name="alert" size={15} />
                  <span>{aiError}</span>
                </div>
              )}
              <div className="settings-ai-actions">
                <span className="settings-ai-status">
                  {saved.aiEnabled ? (
                    <>
                      <span className="status-dot on" /> Active · {saved.aiModel} at {saved.aiBaseUrl.replace(/^https?:\/\//, '')}
                    </>
                  ) : (
                    <>
                      <span className="status-dot" /> Off · on-device only
                    </>
                  )}
                </span>
                <div className="settings-ai-buttons">
                  {dirty && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setSettings(saved);
                        setAiError(null);
                      }}
                      disabled={busy !== null}
                    >
                      Reset
                    </button>
                  )}
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSaveAi()} disabled={!loaded || !dirty || busy !== null}>
                    {busy === 'ai' ? <span className="spinner" /> : <Icon name="check" size={14} />} Save AI settings
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Google Drive Sync --------------------------------------------- */}
          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon">
                <Icon name="upload" size={18} />
              </span>
              <div>
                <h2 className="settings-section-title">Google Drive sync</h2>
                <p className="settings-section-sub">
                  Back up your library to <code>PostVault/postvault-db.json</code> and individual screenshots to{' '}
                  <code>PostVault/Screenshots/</code>. Google’s account chooser opens every time so you can pick which Drive account to use. Local IndexedDB stays your fast offline cache.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="field-label" htmlFor="settings-drive-client-id">
                Google OAuth Client ID (Web application)
              </label>
              <input
                id="settings-drive-client-id"
                className="input"
                type="text"
                placeholder="1234567890-abcdef.apps.googleusercontent.com"
                value={settings.driveClientId ?? ''}
                onChange={(e) => setSettings((prev) => ({ ...prev, driveClientId: e.target.value }))}
              />
              {driveRedirectUri && (
                <div style={{ fontSize: 12, opacity: 0.85, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>Authorized redirect URI:</span>
                  <code style={{ userSelect: 'all' }}>{driveRedirectUri}</code>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(driveRedirectUri);
                      onToast('Copied redirect URI.', 'success');
                    }}
                  >
                    Copy
                  </button>
                </div>
              )}
              {settings.driveLastSyncAt && (
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  Last synced: {new Date(settings.driveLastSyncAt).toLocaleString()}
                </div>
              )}
              <div className="settings-data-grid" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="data-action"
                  onClick={() => void handleDriveSync()}
                  disabled={busy !== null}
                >
                  <span className="data-action-icon">
                    {busy === 'drive-sync' ? <span className="spinner" /> : <Icon name="upload" size={18} />}
                  </span>
                  <span className="data-action-text">
                    <strong>Sync to Google Drive</strong>
                    <small>Choose Google account &amp; upload DB + new screenshots.</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="data-action"
                  onClick={() => void handleDriveRestore()}
                  disabled={busy !== null}
                >
                  <span className="data-action-icon">
                    {busy === 'drive-restore' ? <span className="spinner" /> : <Icon name="download" size={18} />}
                  </span>
                  <span className="data-action-text">
                    <strong>Restore from Google Drive</strong>
                    <small>Choose Google account &amp; pull DB + screenshots locally.</small>
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* Data ---------------------------------------------------------- */}
          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon">
                <Icon name="layers" size={18} />
              </span>
              <div>
                <h2 className="settings-section-title">Your data</h2>
                <p className="settings-section-sub">Everything is stored in this browser profile. Back it up as a single JSON file, move it to another profile, or start fresh.</p>
              </div>
            </div>

            <div className="settings-stats">
              <div className="settings-stat">
                <strong className="serif">{items.length}</strong>
                <span>Items</span>
              </div>
              <div className="settings-stat">
                <strong className="serif">{shots}</strong>
                <span>Screenshots</span>
              </div>
              <div className="settings-stat">
                <strong className="serif">{ocrIndexed}</strong>
                <span>OCR indexed</span>
              </div>
              <div className="settings-stat">
                <strong className="serif">{reminderCount}</strong>
                <span>Active reminders</span>
              </div>
              <div className="settings-stat">
                <strong className="serif">{formatStorage(usage)}</strong>
                <span>Storage used</span>
              </div>
            </div>

            <div className="settings-data-grid">
              <button type="button" className="data-action" onClick={() => void handleExport()} disabled={busy !== null}>
                <span className="data-action-icon">
                  {busy === 'export' ? <span className="spinner" /> : <Icon name="download" size={18} />}
                </span>
                <span className="data-action-text">
                  <strong>Export backup</strong>
                  <small>Items, notes, tasks, tags and screenshots in one JSON file.</small>
                </span>
              </button>
              <button type="button" className="data-action" onClick={() => importRef.current?.click()} disabled={busy !== null}>
                <span className="data-action-icon">
                  {busy === 'import' ? <span className="spinner" /> : <Icon name="upload" size={18} />}
                </span>
                <span className="data-action-text">
                  <strong>Import backup</strong>
                  <small>Merge a PostVault backup; items with the same id are replaced.</small>
                </span>
              </button>
              <input ref={importRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} onChange={(event) => void handleImportFile(event)} />
              <button type="button" className="data-action" onClick={() => void handleDemo()} disabled={busy !== null}>
                <span className="data-action-icon">
                  {busy === 'demo' ? <span className="spinner" /> : <Icon name="sparkles" size={18} />}
                </span>
                <span className="data-action-text">
                  <strong>Add demo library</strong>
                  <small>Eight realistic posts with mock screenshots, OCR text, tasks and reminders.</small>
                </span>
              </button>
              <button type="button" className="data-action data-action--danger" onClick={handleClear} disabled={busy !== null || items.length === 0}>
                <span className="data-action-icon">
                  <Icon name="trash" size={18} />
                </span>
                <span className="data-action-text">
                  <strong>Clear all data</strong>
                  <small>Delete every saved item and screenshot from this browser.</small>
                </span>
              </button>
            </div>
          </section>

          {/* About --------------------------------------------------------- */}
          <section className="settings-about">
            <div className="settings-about-brand">
              <img src="icons/icon48.png" width={34} height={34} alt="" />
              <div>
                <strong>PostVault {getAppVersion()}</strong>
                <span>A local-first memory for LinkedIn.</span>
              </div>
            </div>
            <ul className="settings-about-list">
              <li>
                <Icon name="lock" size={13} /> Saved posts, screenshots and notes never leave this browser unless you enable AI enrichment.
              </li>
              <li>
                <Icon name="cpu" size={13} /> Screenshot OCR runs on-device with Tesseract.js. No OCR data is uploaded.
              </li>
              <li>
                <Icon name="bell" size={13} /> Reminders use Chrome alarms and notifications, so they fire even when no PostVault tab is open.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
