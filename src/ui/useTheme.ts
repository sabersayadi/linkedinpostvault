import { useCallback, useEffect, useState } from 'react';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  loadStoredTheme,
  mirrorTheme,
  nextTheme,
  normalizeTheme,
  storeTheme,
  themeFromDocument,
  type Theme,
} from '../lib/theme';

/**
 * Applies and synchronizes the shared theme for the current extension page.
 * Defaults to light; follows `chrome.storage.local` changes from other open
 * dashboard/side-panel windows.
 */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [theme, setTheme] = useState<Theme>(() => themeFromDocument());

  useEffect(() => {
    let active = true;
    applyTheme(themeFromDocument());
    void loadStoredTheme().then((stored) => {
      if (!active) return;
      applyTheme(stored);
      mirrorTheme(stored);
      setTheme(stored);
    });

    const onStorageChange = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== 'local' || !(THEME_STORAGE_KEY in changes)) return;
      const next = normalizeTheme(changes[THEME_STORAGE_KEY]?.newValue);
      applyTheme(next);
      mirrorTheme(next);
      setTheme(next);
    };
    chrome.storage.onChanged.addListener(onStorageChange);

    const onLocalStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY || event.newValue === null) return;
      const next = normalizeTheme(event.newValue);
      applyTheme(next);
      setTheme(next);
    };
    window.addEventListener('storage', onLocalStorage);

    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(onStorageChange);
      window.removeEventListener('storage', onLocalStorage);
    };
    // Run once on mount; state is owned by this hook afterward.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleTheme = useCallback(() => {
    const next = nextTheme(theme);
    applyTheme(next);
    mirrorTheme(next);
    setTheme(next);
    void storeTheme(next);
  }, [theme]);

  return { theme, toggleTheme };
}
