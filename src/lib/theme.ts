/**
 * Shared light/dark theme state for the PostVault dashboard and side panel.
 *
 * `chrome.storage.local` is the source of truth so every open extension page
 * stays in sync. A synchronous localStorage mirror lets each page apply the
 * theme before first paint and avoid a flash of the wrong palette.
 */

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'postvault.theme';
export const THEME_MIRROR_KEY = 'postvault.theme';

export function normalizeTheme(value: unknown): Theme {
  return value === 'dark' ? 'dark' : 'light';
}

export function themeFromDocument(doc: Document = document): Theme {
  return doc.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme: Theme, doc: Document = document): void {
  const root = doc.documentElement;
  if (theme === 'dark') root.dataset.theme = 'dark';
  else root.removeAttribute('data-theme');
  root.style.colorScheme = theme;
}

export function readMirroredTheme(): Theme {
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_MIRROR_KEY));
  } catch {
    return 'light';
  }
}

export function mirrorTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_MIRROR_KEY, theme);
  } catch {
    // Storage can be unavailable in restricted contexts; the theme still applies.
  }
}

export async function loadStoredTheme(): Promise<Theme> {
  try {
    const stored = await chrome.storage.local.get(THEME_STORAGE_KEY);
    return normalizeTheme(stored?.[THEME_STORAGE_KEY]);
  } catch {
    return readMirroredTheme();
  }
}

export async function storeTheme(theme: Theme): Promise<void> {
  try {
    await chrome.storage.local.set({ [THEME_STORAGE_KEY]: theme });
  } catch {
    // Keep the in-page toggle working even if storage rejects the write.
  }
}

export function nextTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}

export function themeToggleLabel(theme: Theme): string {
  return theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
}
