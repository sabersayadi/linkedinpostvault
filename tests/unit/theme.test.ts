// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  loadStoredTheme,
  mirrorTheme,
  nextTheme,
  normalizeTheme,
  readMirroredTheme,
  storeTheme,
  themeFromDocument,
  themeToggleLabel,
} from '../../src/lib/theme';

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.style.removeProperty('color-scheme');
  vi.unstubAllGlobals();
});

describe('theme state', () => {
  it('defaults to light and normalizes unknown values', () => {
    expect(normalizeTheme(undefined)).toBe('light');
    expect(normalizeTheme(null)).toBe('light');
    expect(normalizeTheme('light')).toBe('light');
    expect(normalizeTheme('sepia')).toBe('light');
    expect(normalizeTheme('dark')).toBe('dark');
  });

  it('toggles between light and dark with matching labels', () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');
    expect(themeToggleLabel('light')).toBe('Switch to dark mode');
    expect(themeToggleLabel('dark')).toBe('Switch to light mode');
  });

  it('applies the theme to the document root and reads it back', () => {
    expect(themeFromDocument()).toBe('light');
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeFromDocument()).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(themeFromDocument()).toBe('light');
  });

  it('mirrors the theme synchronously for no-flash loads', () => {
    expect(readMirroredTheme()).toBe('light');
    mirrorTheme('dark');
    expect(localStorage.getItem('postvault.theme')).toBe('dark');
    expect(readMirroredTheme()).toBe('dark');
    mirrorTheme('light');
    expect(readMirroredTheme()).toBe('light');
  });

  it('stores and loads the shared theme through chrome.storage.local', async () => {
    const store: Record<string, unknown> = {};
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: store[key] })),
          set: vi.fn(async (values: Record<string, unknown>) => {
            Object.assign(store, values);
          }),
        },
      },
    });
    expect(await loadStoredTheme()).toBe('light');
    await storeTheme('dark');
    expect(store[THEME_STORAGE_KEY]).toBe('dark');
    expect(await loadStoredTheme()).toBe('dark');
  });
});
